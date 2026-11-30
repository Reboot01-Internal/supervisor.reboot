package handlers

import (
	"encoding/base64"
	"encoding/json"
	"net/http"
	"strconv"
	"strings"
)

// Reboot verifies the signature before its token claims are used as identity.
// Client-supplied identity/role headers are not sufficient for private punch records.
type verifiedRebootUser struct {
	Login string `json:"login"`
	Email string `json:"email"`
}

func verifiedRebootIdentity(w http.ResponseWriter, r *http.Request, fields string) (verifiedRebootUser, bool) {
	token := strings.TrimSpace(strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer "))
	parts := strings.Split(token, ".")
	if len(parts) != 3 {
		writeErr(w, 403, "Sign in with your Reboot account to view attendance")
		return verifiedRebootUser{}, false
	}
	payload, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil {
		writeErr(w, 403, "Invalid Reboot session")
		return verifiedRebootUser{}, false
	}
	var claims map[string]any
	if json.Unmarshal(payload, &claims) != nil {
		writeErr(w, 403, "Invalid Reboot session")
		return verifiedRebootUser{}, false
	}
	identity, _ := claims["sub"].(string)
	if identity == "" {
		identity, _ = claims["login"].(string)
	}
	if identity == "" {
		writeErr(w, 403, "Invalid Reboot identity")
		return verifiedRebootUser{}, false
	}
	query := `query($login:String!){user(where:{login:{_eq:$login}},limit:1){` + fields + `}}`
	vars := map[string]any{"login": identity}
	if id, e := strconv.Atoi(identity); e == nil {
		query = `query($id:Int!){user(where:{id:{_eq:$id}},limit:1){` + fields + `}}`
		vars = map[string]any{"id": id}
	}
	data, err := directoryQuery(token, query, vars)
	if err != nil {
		writeErr(w, 403, "Could not verify your Reboot session. Sign in again and retry.")
		return verifiedRebootUser{}, false
	}
	var result struct {
		User []verifiedRebootUser `json:"user"`
	}
	if json.Unmarshal(data, &result) != nil || len(result.User) != 1 || strings.TrimSpace(result.User[0].Login) == "" {
		writeErr(w, 403, "Could not verify your Reboot identity")
		return verifiedRebootUser{}, false
	}
	return result.User[0], true
}
func verifiedAttendanceLogin(w http.ResponseWriter, r *http.Request) (string, bool) {
	user, ok := verifiedRebootIdentity(w, r, "login")
	return user.Login, ok
}
func (a *API) verifiedAttendanceAdmin(w http.ResponseWriter, r *http.Request) bool {
	login, ok := verifiedAttendanceLogin(w, r)
	if !ok {
		return false
	}
	verified := r.Clone(r.Context())
	verified.Header = r.Header.Clone()
	verified.Header.Set("X-User-Login", login)
	return a.attendanceAdmin(w, verified)
}
