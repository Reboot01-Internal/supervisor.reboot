package handlers

import (
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	_ "github.com/mattn/go-sqlite3"
)

func sessionTestAPI(t *testing.T) (*API, string, string) {
	t.Helper()
	conn, err := sql.Open("sqlite3", ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = conn.Close() })
	if _, err = conn.Exec(`
		CREATE TABLE users(id INTEGER PRIMARY KEY, full_name TEXT, email TEXT, nickname TEXT, role TEXT, is_active INTEGER);
		CREATE TABLE auth_sessions(token_hash TEXT PRIMARY KEY, user_id INTEGER, expires_at TEXT, created_at TEXT, last_seen_at TEXT);
		INSERT INTO users VALUES
		  (1,'Admin','admin@test','admin','admin',1),
		  (2,'Student','student@test','student','student',1);
	`); err != nil {
		t.Fatal(err)
	}
	adminToken, studentToken := "admin-session", "student-session"
	expires := time.Now().UTC().Add(time.Hour).Format(time.RFC3339)
	if _, err = conn.Exec(`INSERT INTO auth_sessions VALUES(?,?,?,'',''),(?,?,?,'','')`,
		sessionTokenHash(adminToken), 1, expires,
		sessionTokenHash(studentToken), 2, expires,
	); err != nil {
		t.Fatal(err)
	}
	return &API{conn: conn}, adminToken, studentToken
}

func addSessionCookie(req *http.Request, token string) {
	req.AddCookie(&http.Cookie{Name: sessionCookieName, Value: token})
}

func TestRequireSessionRejectsMissingCredential(t *testing.T) {
	a, _, _ := sessionTestAPI(t)
	req := httptest.NewRequest("GET", "/admin/profile/summary", nil)
	req.Header.Set("X-User-Email", "admin@test")
	req.Header.Set("X-User-Role", "admin")
	req.Header.Set("X-User-Login", "admin")
	w := httptest.NewRecorder()
	a.RequireSession(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {
		t.Fatal("request without a session reached handler")
	})).ServeHTTP(w, req)
	if w.Code != http.StatusUnauthorized {
		t.Fatalf("status %d: %s", w.Code, w.Body.String())
	}
}

func TestRequireSessionIgnoresForgedIdentityHeaders(t *testing.T) {
	a, _, studentToken := sessionTestAPI(t)
	req := httptest.NewRequest("GET", "/admin/profile/summary", nil)
	addSessionCookie(req, studentToken)
	req.Header.Set("X-User-Email", "admin@test")
	req.Header.Set("X-User-Role", "admin")
	req.Header.Set("X-User-Login", "admin")
	w := httptest.NewRecorder()
	a.RequireSession(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		user, ok := currentUser(r)
		if !ok || user.ID != 2 || user.Role != "student" || actorID(r, a.conn) != 2 {
			t.Fatalf("wrong session identity: %#v", user)
		}
		if r.Header.Get("X-User-Email") != "" || r.Header.Get("X-User-Role") != "" || r.Header.Get("X-User-Login") != "" {
			t.Fatalf("forged headers reached handler: %v", r.Header)
		}
		w.WriteHeader(http.StatusNoContent)
	})).ServeHTTP(w, req)
	if w.Code != http.StatusNoContent {
		t.Fatalf("status %d: %s", w.Code, w.Body.String())
	}
}

func TestAdminRouteRejectsStudentSession(t *testing.T) {
	a, _, studentToken := sessionTestAPI(t)
	req := httptest.NewRequest("GET", "/admin/attendance/members", nil)
	addSessionCookie(req, studentToken)
	w := httptest.NewRecorder()
	a.RequireSession(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if a.attendanceAdmin(w, r) {
			t.Fatal("student passed admin authorization")
		}
	})).ServeHTTP(w, req)
	if w.Code != http.StatusForbidden {
		t.Fatalf("status %d: %s", w.Code, w.Body.String())
	}
}

func TestRequireSessionAllowsValidSession(t *testing.T) {
	a, adminToken, _ := sessionTestAPI(t)
	req := httptest.NewRequest("GET", "/admin/attendance/members", nil)
	addSessionCookie(req, adminToken)
	w := httptest.NewRecorder()
	a.RequireSession(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !a.attendanceAdmin(w, r) {
			t.Fatal("valid admin session was rejected")
		}
		w.WriteHeader(http.StatusNoContent)
	})).ServeHTTP(w, req)
	if w.Code != http.StatusNoContent {
		t.Fatalf("status %d: %s", w.Code, w.Body.String())
	}
}

func TestCreateSessionUsesVerifiedIdentityAndDatabaseRole(t *testing.T) {
	a, _, _ := sessionTestAPI(t)
	token := "header." + base64.RawURLEncoding.EncodeToString([]byte(`{"login":"student","role":"admin"}`)) + ".signature"
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer "+token {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"data": map[string]any{"user": []map[string]string{{"login": "student", "email": "student@test"}}}})
	}))
	defer server.Close()
	t.Setenv("SCHOOL_URL", server.URL)

	req := httptest.NewRequest("POST", "/auth/session", nil)
	req.Header.Set("Authorization", "Bearer "+token)
	w := httptest.NewRecorder()
	a.CreateSession(w, req)
	if w.Code != http.StatusOK || !strings.Contains(w.Body.String(), `"role":"student"`) {
		t.Fatalf("status %d: %s", w.Code, w.Body.String())
	}
	cookies := w.Result().Cookies()
	if len(cookies) != 1 || cookies[0].Name != sessionCookieName || !cookies[0].HttpOnly || cookies[0].Value == "" {
		t.Fatalf("invalid session cookie: %#v", cookies)
	}
}

func TestVerifyRebootTokenRejectsCredentialRejectedByReboot(t *testing.T) {
	token := "header." + base64.RawURLEncoding.EncodeToString([]byte(`{"login":"student"}`)) + ".forged"
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusUnauthorized)
		_, _ = w.Write([]byte(`{"errors":[{"message":"invalid token"}]}`))
	}))
	defer server.Close()
	t.Setenv("SCHOOL_URL", server.URL)
	if _, err := verifyRebootToken(token); err == nil {
		t.Fatal("Reboot-rejected token was accepted")
	}
}
