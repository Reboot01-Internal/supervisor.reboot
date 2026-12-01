package handlers

import (
	"database/sql"
	"net/http"
)

// actorID returns only the user installed by RequireSession. The database
// parameter remains in the signature to keep call sites small and reviewable.
func actorID(r *http.Request, _ *sql.DB) int64 {
	user, ok := currentUser(r)
	if !ok {
		return 0
	}
	return user.ID
}

func actorRole(r *http.Request) string {
	user, _ := currentUser(r)
	return user.Role
}
