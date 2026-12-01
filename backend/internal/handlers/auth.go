package handlers

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"net/http"
	"strings"
	"time"
)

const (
	sessionCookieName = "taskflow_session"
	sessionLifetime   = 7 * 24 * time.Hour
)

type authenticatedUser struct {
	ID       int64
	FullName string
	Email    string
	Login    string
	Role     string
}

type authContextKey struct{}

func sessionTokenHash(token string) string {
	sum := sha256.Sum256([]byte(token))
	return hex.EncodeToString(sum[:])
}

func newSessionToken() (string, error) {
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return hex.EncodeToString(b), nil
}

func requestIsHTTPS(r *http.Request) bool {
	if r.TLS != nil || strings.EqualFold(strings.TrimSpace(r.Header.Get("X-Forwarded-Proto")), "https") {
		return true
	}
	host := strings.ToLower(strings.Split(strings.TrimSpace(r.Host), ":")[0])
	return host != "" && host != "localhost" && host != "127.0.0.1" && host != "::1"
}

func setSessionCookie(w http.ResponseWriter, r *http.Request, token string, expires time.Time) {
	http.SetCookie(w, &http.Cookie{
		Name:     sessionCookieName,
		Value:    token,
		Path:     "/",
		HttpOnly: true,
		Secure:   requestIsHTTPS(r),
		SameSite: http.SameSiteLaxMode,
		Expires:  expires,
		MaxAge:   int(time.Until(expires).Seconds()),
	})
}

func clearSessionCookie(w http.ResponseWriter, r *http.Request) {
	http.SetCookie(w, &http.Cookie{
		Name:     sessionCookieName,
		Path:     "/",
		HttpOnly: true,
		Secure:   requestIsHTTPS(r),
		SameSite: http.SameSiteLaxMode,
		Expires:  time.Unix(1, 0),
		MaxAge:   -1,
	})
}

func currentUser(r *http.Request) (authenticatedUser, bool) {
	user, ok := r.Context().Value(authContextKey{}).(authenticatedUser)
	return user, ok && user.ID > 0
}

func (a *API) RequireSession(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		cookie, err := r.Cookie(sessionCookieName)
		if err != nil || strings.TrimSpace(cookie.Value) == "" {
			writeErr(w, http.StatusUnauthorized, "sign in required")
			return
		}

		var user authenticatedUser
		var expiresAt string
		hash := sessionTokenHash(cookie.Value)
		err = a.conn.QueryRow(`
			SELECT u.id, u.full_name, LOWER(u.email), IFNULL(u.nickname,''), LOWER(u.role), s.expires_at
			FROM auth_sessions s
			JOIN users u ON u.id = s.user_id
			WHERE s.token_hash = ? AND u.is_active = 1
			LIMIT 1
		`, hash).Scan(&user.ID, &user.FullName, &user.Email, &user.Login, &user.Role, &expiresAt)
		if err != nil {
			clearSessionCookie(w, r)
			writeErr(w, http.StatusUnauthorized, "session expired")
			return
		}
		expires, err := time.Parse(time.RFC3339, expiresAt)
		if err != nil || !expires.After(time.Now().UTC()) {
			_, _ = a.conn.Exec(`DELETE FROM auth_sessions WHERE token_hash = ?`, hash)
			clearSessionCookie(w, r)
			writeErr(w, http.StatusUnauthorized, "session expired")
			return
		}
		if user.Role != "admin" && user.Role != "supervisor" && user.Role != "student" {
			writeErr(w, http.StatusForbidden, "account role is not supported")
			return
		}

		// Never let legacy client identity headers reach handlers.
		r.Header.Del("X-User-Email")
		r.Header.Del("X-User-Login")
		r.Header.Del("X-User-Role")
		ctx := context.WithValue(r.Context(), authContextKey{}, user)
		next.ServeHTTP(w, r.WithContext(ctx))
	})
}

func (a *API) CreateSession(w http.ResponseWriter, r *http.Request) {
	authorization := strings.TrimSpace(r.Header.Get("Authorization"))
	if !strings.HasPrefix(authorization, "Bearer ") {
		writeErr(w, http.StatusUnauthorized, "valid Reboot sign-in required")
		return
	}
	rebootToken := strings.TrimSpace(strings.TrimPrefix(authorization, "Bearer "))
	identity, err := verifyRebootToken(rebootToken)
	if err != nil {
		writeErr(w, http.StatusUnauthorized, "could not verify Reboot sign-in")
		return
	}

	var user authenticatedUser
	err = a.conn.QueryRow(`
		SELECT id, full_name, LOWER(email), IFNULL(nickname,''), LOWER(role)
		FROM users
		WHERE is_active = 1
		  AND ((? <> '' AND LOWER(IFNULL(nickname,'')) = LOWER(?))
		       OR (? <> '' AND LOWER(email) = LOWER(?)))
		ORDER BY CASE WHEN LOWER(IFNULL(nickname,'')) = LOWER(?) THEN 0 ELSE 1 END
		LIMIT 1
	`, identity.Login, identity.Login, identity.Email, identity.Email, identity.Login).
		Scan(&user.ID, &user.FullName, &user.Email, &user.Login, &user.Role)
	if err == sql.ErrNoRows {
		writeErr(w, http.StatusForbidden, "your account is not set up in Taskflow yet; contact an admin")
		return
	}
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "could not start session")
		return
	}
	if user.Role != "admin" && user.Role != "supervisor" && user.Role != "student" {
		writeErr(w, http.StatusForbidden, "account role is not supported")
		return
	}

	token, err := newSessionToken()
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "could not start session")
		return
	}
	expires := time.Now().UTC().Add(sessionLifetime)
	_, _ = a.conn.Exec(`DELETE FROM auth_sessions WHERE expires_at <= ?`, time.Now().UTC().Format(time.RFC3339))
	if _, err = a.conn.Exec(`INSERT INTO auth_sessions(token_hash,user_id,expires_at) VALUES(?,?,?)`, sessionTokenHash(token), user.ID, expires.Format(time.RFC3339)); err != nil {
		writeErr(w, http.StatusInternalServerError, "could not start session")
		return
	}
	setSessionCookie(w, r, token, expires)
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, http.StatusOK, sessionUserResponse(user))
}

func sessionUserResponse(user authenticatedUser) map[string]any {
	return map[string]any{
		"id":                 user.ID,
		"full_name":          user.FullName,
		"email":              user.Email,
		"nickname":           user.Login,
		"role":               user.Role,
		"directory_delegate": isTemporaryAdmin(user.Login),
	}
}

func (a *API) Me(w http.ResponseWriter, r *http.Request) {
	user, ok := currentUser(r)
	if !ok {
		writeErr(w, http.StatusUnauthorized, "sign in required")
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, http.StatusOK, sessionUserResponse(user))
}

// ResolveUserRole is retained for the frontend capability check, but it can
// resolve only the signed-in caller and never acts as a public directory.
func (a *API) ResolveUserRole(w http.ResponseWriter, r *http.Request) {
	a.Me(w, r)
}

func (a *API) Logout(w http.ResponseWriter, r *http.Request) {
	if cookie, err := r.Cookie(sessionCookieName); err == nil {
		_, _ = a.conn.Exec(`DELETE FROM auth_sessions WHERE token_hash = ?`, sessionTokenHash(cookie.Value))
	}
	clearSessionCookie(w, r)
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}
