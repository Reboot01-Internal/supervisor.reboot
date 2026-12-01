package handlers

import (
	"net/http"
	"taskflow/internal/utils"
)

func (a *API) UpdateUserStatus(w http.ResponseWriter, r *http.Request) {
	actor := actorID(r, a.conn)
	var login, role string
	var active bool
	if a.conn.QueryRow("SELECT IFNULL(nickname,''), role, is_active FROM users WHERE id=?", actor).Scan(&login, &role, &active) != nil || !active {
		writeErr(w, 403, "active staff account required")
		return
	}
	role = resolvedRole(login, role)
	if role != "admin" {
		writeErr(w, 403, "only admins can change account status")
		return
	}
	var req struct {
		UserID int64 `json:"user_id"`
		Active *bool `json:"is_active"`
	}
	if utils.ReadJSON(r, &req) != nil || req.UserID <= 0 || req.Active == nil {
		writeErr(w, 400, "user_id and is_active required")
		return
	}
	var targetRole, targetLogin string
	if a.conn.QueryRow("SELECT role, IFNULL(nickname,'') FROM users WHERE id=?", req.UserID).Scan(&targetRole, &targetLogin) != nil {
		writeErr(w, 404, "user not found")
		return
	}
	if req.UserID == actor || resolvedRole(targetLogin, targetRole) == "admin" {
		writeErr(w, 403, "this account is protected")
		return
	}
	if _, err := a.conn.Exec("UPDATE users SET is_active=? WHERE id=?", *req.Active, req.UserID); err != nil {
		writeErr(w, 500, "could not update account status")
		return
	}
	writeJSON(w, 200, map[string]any{"is_active": *req.Active})
}
