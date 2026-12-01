package handlers

import (
	"encoding/base64"
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"strings"
)

type verifiedRebootUser struct {
	Login string `json:"login"`
	Email string `json:"email"`
}

// verifyRebootToken uses the decoded claim only to select the identity to ask
// Reboot about. The identity becomes trusted only when Reboot accepts the same
// token and returns exactly one matching user.
func verifyRebootToken(token string) (verifiedRebootUser, error) {
	parts := strings.Split(strings.TrimSpace(token), ".")
	if len(parts) != 3 {
		return verifiedRebootUser{}, errors.New("invalid token")
	}
	payload, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil {
		return verifiedRebootUser{}, errors.New("invalid token")
	}
	var claims map[string]any
	if json.Unmarshal(payload, &claims) != nil {
		return verifiedRebootUser{}, errors.New("invalid token")
	}
	identity, _ := claims["login"].(string)
	if identity == "" {
		identity, _ = claims["sub"].(string)
	}
	if identity == "" {
		if hasura, ok := claims["https://hasura.io/jwt/claims"].(map[string]any); ok {
			identity, _ = hasura["x-hasura-user-id"].(string)
		}
	}
	identity = strings.TrimSpace(identity)
	if identity == "" {
		return verifiedRebootUser{}, errors.New("missing identity")
	}

	query := `query($login:String!){user(where:{login:{_eq:$login}},limit:1){login email}}`
	vars := map[string]any{"login": identity}
	if id, err := strconv.Atoi(identity); err == nil {
		query = `query($id:Int!){user(where:{id:{_eq:$id}},limit:1){login email}}`
		vars = map[string]any{"id": id}
	}
	data, err := directoryQuery(token, query, vars)
	if err != nil {
		return verifiedRebootUser{}, err
	}
	var result struct {
		User []verifiedRebootUser `json:"user"`
	}
	if json.Unmarshal(data, &result) != nil || len(result.User) != 1 || strings.TrimSpace(result.User[0].Login) == "" {
		return verifiedRebootUser{}, errors.New("identity not verified")
	}
	result.User[0].Login = strings.ToLower(strings.TrimSpace(result.User[0].Login))
	result.User[0].Email = strings.ToLower(strings.TrimSpace(result.User[0].Email))
	return result.User[0], nil
}

func verifiedAttendanceLogin(w http.ResponseWriter, r *http.Request) (string, bool) {
	user, ok := currentUser(r)
	if !ok || strings.TrimSpace(user.Login) == "" {
		writeErr(w, http.StatusUnauthorized, "sign in required")
		return "", false
	}
	return user.Login, true
}

func (a *API) verifiedAttendanceAdmin(w http.ResponseWriter, r *http.Request) bool {
	return a.attendanceAdmin(w, r)
}
