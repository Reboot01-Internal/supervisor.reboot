package handlers

import (
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"

	"taskflow/internal/db"
	"taskflow/internal/models"
)

func TestPrivateNotesFollowReassignmentAndOnlyAdminsResolve(t *testing.T) {
	school := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var request struct{ Variables map[string]string }
		if json.NewDecoder(r.Body).Decode(&request) != nil {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		login := request.Variables["login"]
		_ = json.NewEncoder(w).Encode(map[string]any{"data": map[string]any{"user": []map[string]string{
			{"login": login, "email": login + "@example.test"},
		}}})
	}))
	defer school.Close()
	t.Setenv("SCHOOL_URL", school.URL)
	conn, err := sql.Open("sqlite3", ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	conn.SetMaxOpenConns(1)
	exec := func(query string) {
		t.Helper()
		if _, err := conn.Exec(query); err != nil {
			t.Fatal(err)
		}
	}
	exec(`CREATE TABLE users (id INTEGER PRIMARY KEY, full_name TEXT, email TEXT, nickname TEXT, role TEXT, is_active INTEGER);
		CREATE TABLE user_roles (user_id INTEGER, role TEXT);
		CREATE TABLE supervisor_students (supervisor_user_id INTEGER, student_user_id INTEGER);
		INSERT INTO users VALUES
		(1,'Admin','admin@example.test','admin','admin',1),(2,'First','first@example.test','first','supervisor',1),
		(3,'Second','second@example.test','second','supervisor',1),(4,'Talent','talent@example.test','talent','student',1);
		INSERT INTO supervisor_students VALUES (2,4);`)
	migration, err := os.ReadFile("../../migrations/016_student_private_notes.sql")
	if err != nil {
		t.Fatal(err)
	}
	exec(string(migration))
	exec("INSERT INTO student_private_notes (student_user_id, author_user_id, body) VALUES (4,2,'Older note')")
	for i := 0; i < 2; i++ {
		if err := db.EnsurePrivateNoteCategories(conn); err != nil {
			t.Fatal(err)
		}
	}

	a := &API{conn: conn}
	call := func(handler http.HandlerFunc, login, method, path, body string, want int) []byte {
		t.Helper()
		r := httptest.NewRequest(method, path, strings.NewReader(body))
		payload, _ := json.Marshal(map[string]string{"sub": login})
		r.Header.Set("Authorization", "Bearer header."+base64.RawURLEncoding.EncodeToString(payload)+".signature")
		r.Header.Set("X-User-Role", "admin")
		r.Header.Set("X-User-Email", "admin@example.test")
		w := httptest.NewRecorder()
		handler(w, r)
		if w.Code != want {
			t.Fatalf("%s %s as %s: got %d want %d: %s", method, path, login, w.Code, want, w.Body.String())
		}
		return w.Body.Bytes()
	}
	const profile = "/admin/profile/notes?user_id=4"
	call(a.AddStudentPrivateNote, "first", "POST", profile, `{"user_id":4,"category":"complaint","body":"Review needed"}`, 201)
	call(a.ListStudentPrivateNotes, "talent", "GET", profile, "", 403)
	exec("UPDATE supervisor_students SET supervisor_user_id = 3")
	call(a.ListStudentPrivateNotes, "first", "GET", profile, "", 403)
	var history []models.StudentPrivateNote
	if err := json.Unmarshal(call(a.ListStudentPrivateNotes, "second", "GET", profile, "", 200), &history); err != nil {
		t.Fatal(err)
	}
	if len(history) != 2 || history[0].Category != "complaint" || history[1].Category != "normal" {
		t.Fatalf("incorrect reassigned history: %+v", history)
	}

	const list = "/admin/dashboard/private-notes"
	const resolve = list + "/resolution"
	const resolution = `{"id":2,"resolved":true}`
	call(a.AdminPrivateNotes, "second", "GET", list, "", 403)
	call(a.AdminResolvePrivateNote, "second", "POST", resolve, resolution, 403)
	call(a.AdminResolvePrivateNote, "admin", "POST", resolve, resolution, 204)
	var result struct{ Notes []models.StudentPrivateNote }
	if err := json.Unmarshal(call(a.AdminPrivateNotes, "admin", "GET", list+"?resolution=resolved", "", 200), &result); err != nil {
		t.Fatal(err)
	}
	if len(result.Notes) != 1 || result.Notes[0].ResolvedAt == "" {
		t.Fatal("resolved complaint is missing")
	}
	call(a.AdminResolvePrivateNote, "admin", "POST", resolve, `{"id":2,"resolved":false}`, 204)
	if err := json.Unmarshal(call(a.AdminPrivateNotes, "admin", "GET", list+"?resolution=open", "", 200), &result); err != nil {
		t.Fatal(err)
	}
	if len(result.Notes) != 1 || result.Notes[0].ResolvedAt != "" {
		t.Fatal("reopened complaint is missing")
	}
	exec(`UPDATE student_private_notes SET created_at = '2026-10-31 21:00:00' WHERE id = 2;
		INSERT INTO student_private_notes (student_user_id, author_user_id, body, category, created_at)
		VALUES (4,2,'Previous month complaint','complaint','2026-10-31 20:59:59'),
		       (4,2,'Following month complaint','complaint','2026-11-30 21:00:00');`)
	if err := json.Unmarshal(call(a.AdminPrivateNotes, "admin", "GET", list+"?month=2026-11&resolution=open", "", 200), &result); err != nil {
		t.Fatal(err)
	}
	if len(result.Notes) != 1 || result.Notes[0].ID != 2 {
		t.Fatalf("incorrect Bahrain month boundaries: %+v", result.Notes)
	}
	call(a.AdminPrivateNotes, "admin", "GET", list+"?month=2026-13", "", 400)

}
