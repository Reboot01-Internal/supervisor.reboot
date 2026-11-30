package handlers

import (
	"encoding/json"
	"net/http"
	"regexp"
	"strconv"
	"strings"
)

var supervisorCPRPattern = regexp.MustCompile(`^[0-9]{9}$`)

func (a *API) AdminSupervisorSupportCPR(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if !a.verifiedAttendanceAdmin(w, r) {
		return
	}
	id, err := strconv.ParseInt(r.URL.Query().Get("user_id"), 10, 64)
	if err != nil || id <= 0 {
		writeErr(w, http.StatusBadRequest, "Select a supervisor")
		return
	}
	var login string
	err = a.conn.QueryRowContext(r.Context(), `
		SELECT COALESCE(u.nickname, '')
		FROM users u JOIN supervisor_files sf ON sf.supervisor_user_id = u.id
		WHERE u.id = ? AND u.is_active = 1
		  AND (u.role = 'supervisor' OR EXISTS (
		    SELECT 1 FROM user_roles ur WHERE ur.user_id = u.id AND ur.role = 'supervisor'
		  ))`, id).Scan(&login)
	if err != nil || strings.TrimSpace(login) == "" {
		writeErr(w, http.StatusNotFound, "This supervisor has no linked Reboot login")
		return
	}

	token, err := getRebootAdminToken()
	if err != nil {
		writeErr(w, http.StatusBadGateway, "Could not connect to Reboot GraphQL")
		return
	}
	data, err := directoryQuery(token, `query SupervisorSupportCPR($login: String!) {
		user(where: {login: {_eq: $login}}, limit: 1) {
			cpr: attrs(path: "CPRnumber")
		}
	}`, map[string]string{"login": strings.TrimSpace(login)})
	var result struct {
		Users []struct {
			CPR json.RawMessage `json:"cpr"`
		} `json:"user"`
	}
	if err != nil || json.Unmarshal(data, &result) != nil {
		writeErr(w, http.StatusBadGateway, "Could not look up the CPR in Reboot GraphQL")
		return
	}
	cpr := ""
	if len(result.Users) == 1 {
		raw := strings.Trim(string(result.Users[0].CPR), `"`)
		value := strings.Join(strings.Fields(raw), "")
		if supervisorCPRPattern.MatchString(value) {
			cpr = value
		}
	}
	writeJSON(w, http.StatusOK, map[string]string{"cpr": cpr})
}
