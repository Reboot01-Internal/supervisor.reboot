package handlers

import (
	"net/http"
	"strconv"
	"strings"
	"time"

	"taskflow/internal/db"
	"taskflow/internal/utils"
)

func validPrivateNoteCategory(category string) bool {
	switch category {
	case "complaint", "positive", "concern", "warning", "normal":
		return true
	}
	return false
}

func (a *API) privateNoteViewer(w http.ResponseWriter, r *http.Request) (int64, string, bool) {
	w.Header().Set("Cache-Control", "no-store")
	user, ok := verifiedRebootIdentity(w, r, "login email")
	if !ok {
		return 0, "", false
	}
	email := strings.TrimSpace(user.Email)
	var id int64
	var role string
	var active bool
	err := a.conn.QueryRowContext(r.Context(), "SELECT id, role, is_active FROM users WHERE email = ? COLLATE NOCASE", email).Scan(&id, &role, &active)
	if email == "" || err != nil || !active {
		writeErr(w, http.StatusForbidden, "Staff access required")
		return 0, "", false
	}
	role = resolvedRole(user.Login, role)
	if role != "admin" && role != "supervisor" {
		writeErr(w, http.StatusForbidden, "Staff access required")
		return 0, "", false
	}
	return id, role, true
}

func (a *API) AdminPrivateNotes(w http.ResponseWriter, r *http.Request) {
	_, role, ok := a.privateNoteViewer(w, r)
	if !ok {
		return
	}
	if role != "admin" {
		writeErr(w, http.StatusForbidden, "Admin access required")
		return
	}
	category := r.URL.Query().Get("category")
	if category == "" {
		category = "complaint"
	}
	resolution := r.URL.Query().Get("resolution")
	offset := 0
	if raw := r.URL.Query().Get("offset"); raw != "" {
		value, err := strconv.Atoi(raw)
		if err != nil || value < 0 {
			writeErr(w, http.StatusBadRequest, "Invalid notes offset")
			return
		}
		offset = value
	}
	if !validPrivateNoteCategory(category) || (resolution != "" && (category != "complaint" || (resolution != "open" && resolution != "resolved"))) {
		writeErr(w, http.StatusBadRequest, "Invalid notes filter")
		return
	}
	var from, until string
	if month := r.URL.Query().Get("month"); month != "" {
		bahrain := time.FixedZone("Asia/Bahrain", 3*60*60)
		start, err := time.ParseInLocation("2006-01", month, bahrain)
		if err != nil || start.Format("2006-01") != month {
			writeErr(w, http.StatusBadRequest, "Choose a valid notes month")
			return
		}
		const sqliteDateTime = "2006-01-02 15:04:05"
		from = start.UTC().Format(sqliteDateTime)
		until = start.AddDate(0, 1, 0).UTC().Format(sqliteDateTime)
	}
	const pageSize = 30
	notes, err := db.ListStudentPrivateNotes(a.conn, 0, category, resolution, from, until, pageSize+1, offset)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "Could not load private notes")
		return
	}
	hasMore := len(notes) > pageSize
	if hasMore {
		notes = notes[:pageSize]
	}
	writeJSON(w, http.StatusOK, map[string]any{"notes": notes, "has_more": hasMore})
}

func (a *API) AdminResolvePrivateNote(w http.ResponseWriter, r *http.Request) {
	_, role, ok := a.privateNoteViewer(w, r)
	if !ok {
		return
	}
	if role != "admin" {
		writeErr(w, http.StatusForbidden, "Admin access required")
		return
	}
	var request struct {
		ID       int64 `json:"id"`
		Resolved *bool `json:"resolved"`
	}
	if err := utils.ReadJSON(r, &request); err != nil || request.ID <= 0 || request.Resolved == nil {
		writeErr(w, http.StatusBadRequest, "Choose a complaint and resolution")
		return
	}
	result, err := a.conn.ExecContext(r.Context(), `
		UPDATE student_private_notes
		SET resolved_at = CASE WHEN ? THEN COALESCE(NULLIF(resolved_at, ''), datetime('now')) ELSE '' END,
		    updated_at = datetime('now')
		WHERE id = ? AND category = 'complaint'`, *request.Resolved, request.ID)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "Could not update complaint")
		return
	}
	if count, _ := result.RowsAffected(); count == 0 {
		writeErr(w, http.StatusNotFound, "Complaint not found")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
