package handlers

import (
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"time"
)

func (a *API) AdminStipendPayments(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if !a.verifiedAttendanceAdmin(w, r) {
		return
	}
	month := r.URL.Query().Get("month")
	if parsed, err := time.Parse("2006-01", month); err != nil || parsed.Format("2006-01") != month {
		writeErr(w, http.StatusBadRequest, "Select a valid report month")
		return
	}
	if r.Method == http.MethodPost {
		var request struct {
			SupervisorIDs []int64 `json:"supervisor_ids"`
		}
		err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 65536)).Decode(&request)
		if err != nil || len(request.SupervisorIDs) == 0 {
			writeErr(w, http.StatusBadRequest, "Select supervisors to approve")
			return
		}
		tx, err := a.conn.BeginTx(r.Context(), nil)
		if err != nil {
			writeErr(w, http.StatusInternalServerError, "Could not save stipend approvals")
			return
		}
		defer tx.Rollback()
		for _, id := range request.SupervisorIDs {
			var eligibleID int64
			err = tx.QueryRowContext(r.Context(), `
				SELECT u.id FROM users u JOIN supervisor_files sf ON sf.supervisor_user_id = u.id
				WHERE u.id = ? AND u.is_active = 1
				AND (u.role = 'supervisor' OR EXISTS (
					SELECT 1 FROM user_roles ur WHERE ur.user_id = u.id AND ur.role = 'supervisor'
				))`, id).Scan(&eligibleID)
			if errors.Is(err, sql.ErrNoRows) {
				writeErr(w, http.StatusBadRequest, "A selected supervisor is unavailable")
				return
			}
			if err == nil {
				_, err = tx.ExecContext(r.Context(), `
					INSERT INTO supervisor_stipend_payments (month, supervisor_user_id) VALUES (?, ?)
					ON CONFLICT(month, supervisor_user_id) DO NOTHING`, month, eligibleID)
			}
			if err != nil {
				writeErr(w, http.StatusInternalServerError, "Could not save stipend approvals")
				return
			}
		}
		if err := tx.Commit(); err != nil {
			writeErr(w, http.StatusInternalServerError, "Could not save stipend approvals")
			return
		}
		w.WriteHeader(http.StatusNoContent)
		return
	}

	rows, err := a.conn.QueryContext(r.Context(), "SELECT supervisor_user_id FROM supervisor_stipend_payments WHERE month = ?", month)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "Could not load stipend statuses")
		return
	}
	defer rows.Close()
	paid := []int64{}
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			writeErr(w, http.StatusInternalServerError, "Could not read stipend statuses")
			return
		}
		paid = append(paid, id)
	}
	if rows.Err() != nil {
		writeErr(w, http.StatusInternalServerError, "Could not read stipend statuses")
		return
	}
	writeJSON(w, http.StatusOK, paid)
}
