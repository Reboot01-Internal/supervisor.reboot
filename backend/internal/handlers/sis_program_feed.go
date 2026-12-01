package handlers

import (
	"crypto/sha256"
	"crypto/subtle"
	"net/http"
	"os"
	"strings"
	"time"

	"taskflow/internal/db"
)

const programFeedRule = "active = account active AND (has a supervisor-student link OR is a member of an active board)"

func (a *API) SISProgramMembers(w http.ResponseWriter, r *http.Request) {
	key := strings.TrimSpace(os.Getenv("SIS_FEED_API_KEY"))
	if key == "" {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "feed disabled"})
		return
	}
	if !validBearerKey(r.Header.Get("Authorization"), key) {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "unauthorized"})
		return
	}

	query := r.URL.Query()
	login, hasLoginFilter := query["login"]
	filterValue := ""
	if hasLoginFilter && len(login) > 0 {
		filterValue = strings.ToLower(strings.TrimSpace(login[0]))
	}
	members, err := db.ListProgramMembers(a.conn, filterValue, hasLoginFilter)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "internal server error"})
		return
	}

	writeJSON(w, http.StatusOK, struct {
		GeneratedAt time.Time          `json:"generated_at"`
		Rule        string             `json:"rule"`
		Members     []db.ProgramMember `json:"members"`
	}{
		GeneratedAt: time.Now().UTC(),
		Rule:        programFeedRule,
		Members:     members,
	})
}

func validBearerKey(authorization, expected string) bool {
	scheme, provided, ok := strings.Cut(authorization, " ")
	if !ok || scheme != "Bearer" || provided == "" || strings.Contains(provided, " ") {
		return false
	}
	providedHash := sha256.Sum256([]byte(provided))
	expectedHash := sha256.Sum256([]byte(expected))
	return subtle.ConstantTimeCompare(providedHash[:], expectedHash[:]) == 1
}
