package main

import (
	"database/sql"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"taskflow/internal/db"
	"taskflow/internal/handlers"
)

const programFeedPath = "/integrations/sis/program-members"

func TestSISProgramMembersAuthentication(t *testing.T) {
	conn, router := newProgramFeedTestRouter(t)
	defer conn.Close()

	t.Run("disabled when the environment key is unset", func(t *testing.T) {
		t.Setenv("SIS_FEED_API_KEY", "")
		response := requestProgramFeed(router, "", "")
		if response.Code != http.StatusServiceUnavailable {
			t.Fatalf("status = %d, want %d", response.Code, http.StatusServiceUnavailable)
		}
		if body := response.Body.String(); body != "{\"error\":\"feed disabled\"}\n" {
			t.Fatalf("body = %q", body)
		}
	})

	t.Setenv("SIS_FEED_API_KEY", "test-feed-key")
	for _, test := range []struct {
		name          string
		authorization string
	}{
		{name: "missing key"},
		{name: "wrong key", authorization: "Bearer wrong-key"},
	} {
		t.Run(test.name, func(t *testing.T) {
			response := requestProgramFeed(router, "", test.authorization)
			if response.Code != http.StatusUnauthorized {
				t.Fatalf("status = %d, want %d", response.Code, http.StatusUnauthorized)
			}
		})
	}
}

func TestSISProgramMembersFeed(t *testing.T) {
	conn, router := newProgramFeedTestRouter(t)
	defer conn.Close()
	seedProgramFeed(t, conn)
	t.Setenv("SIS_FEED_API_KEY", "test-feed-key")

	response := requestProgramFeed(router, "", "Bearer test-feed-key")
	if response.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d: %s", response.Code, http.StatusOK, response.Body.String())
	}

	var feed struct {
		GeneratedAt time.Time          `json:"generated_at"`
		Rule        string             `json:"rule"`
		Members     []db.ProgramMember `json:"members"`
	}
	body := response.Body.Bytes()
	if err := json.Unmarshal(body, &feed); err != nil {
		t.Fatal(err)
	}
	if feed.GeneratedAt.Location() != time.UTC || feed.GeneratedAt.IsZero() {
		t.Fatalf("generated_at = %s, want RFC3339 UTC timestamp", feed.GeneratedAt)
	}
	if feed.Rule != "active = account active AND (has a supervisor-student link OR is a member of an active board)" {
		t.Fatalf("rule = %q", feed.Rule)
	}

	members := make(map[string]db.ProgramMember, len(feed.Members))
	for _, member := range feed.Members {
		members[member.Login] = member
	}
	if len(members) != 6 {
		t.Fatalf("member count = %d, want 6", len(members))
	}
	for _, excluded := range []string{"admin", "", "emptylogin"} {
		if _, ok := members[excluded]; ok {
			t.Fatalf("excluded login %q was included", excluded)
		}
	}

	supervisor := members["supervisor"]
	if !supervisor.Active || !supervisor.AccountActive || supervisor.ActiveBoards != 0 {
		t.Fatalf("supervisor status = %#v", supervisor)
	}
	if got, want := strings.Join(supervisor.Roles, ","), "supervisor,student"; got != want {
		t.Fatalf("supervisor roles = %q, want %q", got, want)
	}
	if got, want := strings.Join(supervisor.Supervisees, ","), "studentone,studenttwo"; got != want {
		t.Fatalf("supervisees = %q, want %q", got, want)
	}
	if supervisor.AssignedAt == nil || supervisor.AssignedAt.Format(time.RFC3339) != "2026-10-01T08:00:00Z" {
		t.Fatalf("supervisor assigned_at = %v", supervisor.AssignedAt)
	}

	student := members["studentone"]
	if !student.Active || strings.Join(student.Supervisors, ",") != "supervisor" {
		t.Fatalf("student = %#v", student)
	}
	inactive := members["inactive"]
	if inactive.Active || inactive.AccountActive || len(inactive.Supervisors) != 0 {
		t.Fatalf("inactive member = %#v", inactive)
	}
	inactiveBoardOnly := members["inactiveboard"]
	if inactiveBoardOnly.Active || inactiveBoardOnly.ActiveBoards != 0 || inactiveBoardOnly.AssignedAt != nil {
		t.Fatalf("inactive-board-only member = %#v", inactiveBoardOnly)
	}
	boardMember := members["boardmember"]
	if !boardMember.Active || boardMember.ActiveBoards != 2 || boardMember.AssignedAt != nil {
		t.Fatalf("active board member = %#v", boardMember)
	}

	assertNoSensitiveFields(t, string(body))
}

func TestSISProgramMembersLoginFilter(t *testing.T) {
	conn, router := newProgramFeedTestRouter(t)
	defer conn.Close()
	seedProgramFeed(t, conn)
	t.Setenv("SIS_FEED_API_KEY", "test-feed-key")

	response := requestProgramFeed(router, "?login="+url.QueryEscape(" StudentOne "), "Bearer test-feed-key")
	if response.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d", response.Code, http.StatusOK)
	}
	var feed struct {
		Members []db.ProgramMember `json:"members"`
	}
	if err := json.NewDecoder(response.Body).Decode(&feed); err != nil {
		t.Fatal(err)
	}
	if len(feed.Members) != 1 || feed.Members[0].Login != "studentone" {
		t.Fatalf("filtered members = %#v", feed.Members)
	}

	response = requestProgramFeed(router, "?login=unknown", "Bearer test-feed-key")
	if err := json.NewDecoder(response.Body).Decode(&feed); err != nil {
		t.Fatal(err)
	}
	if len(feed.Members) != 0 {
		t.Fatalf("unknown login members = %#v", feed.Members)
	}
}

func newProgramFeedTestRouter(t *testing.T) (*sql.DB, http.Handler) {
	t.Helper()
	backendRoot, err := filepath.Abs("../..")
	if err != nil {
		t.Fatal(err)
	}
	t.Chdir(backendRoot)

	path := filepath.Join(t.TempDir(), "taskflow.db")
	conn, err := sql.Open("sqlite3", path+"?_foreign_keys=on")
	if err != nil {
		t.Fatal(err)
	}
	if err := runMigrations(conn); err != nil {
		conn.Close()
		t.Fatal(err)
	}

	api := handlers.NewAPI(conn, nil)
	router := chi.NewRouter()
	router.Get(programFeedPath, api.SISProgramMembers)
	return conn, router
}

func seedProgramFeed(t *testing.T, conn *sql.DB) {
	t.Helper()
	_, err := conn.Exec(`
		INSERT INTO users (id, full_name, email, password_hash, role, is_active, nickname, cohort) VALUES
			(1, 'Supervisor Name', 'supervisor@example.test', 'hash', 'supervisor', 1, ' Supervisor ', 'cohort-a'),
			(2, 'Student One Name', 'student1@example.test', 'hash', 'student', 1, 'StudentOne', 'cohort-a'),
			(3, 'Student Two Name', 'student2@example.test', 'hash', 'student', 1, 'StudentTwo', 'cohort-b'),
			(4, 'Inactive Name', 'inactive@example.test', 'hash', 'student', 1, 'Inactive', 'cohort-b'),
			(5, 'Inactive Board Name', 'inactive-board@example.test', 'hash', 'student', 1, 'InactiveBoard', 'cohort-c'),
			(6, 'Admin Name', 'admin@example.test', 'hash', 'admin', 1, 'Admin', 'staff'),
			(7, 'No Login Name', 'no-login@example.test', 'hash', 'student', 1, '   ', 'cohort-c'),
			(8, 'Board Member Name', 'board-member@example.test', 'hash', 'student', 1, 'BoardMember', 'cohort-d');
		INSERT INTO user_roles (user_id, role) VALUES (1, 'student');
		INSERT INTO supervisor_files (id, supervisor_user_id) VALUES (1, 1);
		INSERT INTO boards (id, supervisor_file_id, name, status, created_by) VALUES
			(1, 1, 'Active board one', 'active', 1),
			(2, 1, 'Active board two', 'active', 1),
			(3, 1, 'Inactive board', 'inactive', 1);
		INSERT INTO board_members (board_id, user_id) VALUES (1, 8), (2, 8), (3, 5);
		INSERT INTO supervisor_students (supervisor_user_id, student_user_id, assigned_at) VALUES
			(1, 2, '2026-10-01 08:00:00'),
			(1, 3, '2026-10-02 08:00:00');
		UPDATE users SET is_active = 0 WHERE id = 4;
	`)
	if err != nil {
		t.Fatal(err)
	}
}

func requestProgramFeed(router http.Handler, query, authorization string) *httptest.ResponseRecorder {
	request := httptest.NewRequest(http.MethodGet, programFeedPath+query, nil)
	if authorization != "" {
		request.Header.Set("Authorization", authorization)
	}
	response := httptest.NewRecorder()
	router.ServeHTTP(response, request)
	return response
}

func assertNoSensitiveFields(t *testing.T, body string) {
	t.Helper()
	for _, field := range []string{"\"email\"", "\"full_name\"", "\"name\"", "\"notes\"", "\"cpr\"", "\"stipend\""} {
		if strings.Contains(body, field) {
			t.Fatalf("response unexpectedly includes %s: %s", field, body)
		}
	}
}

func TestSISProgramMembersMergesSharedLogins(t *testing.T) {
	conn, router := newProgramFeedTestRouter(t)
	defer conn.Close()
	seedProgramFeed(t, conn)
	_, err := conn.Exec(`
		INSERT INTO users (id, full_name, email, password_hash, role, is_active, nickname, cohort) VALUES
			(9, 'Second Account', 'second@example.test', 'hash', 'supervisor', 1, 'STUDENTONE', '');
		INSERT INTO supervisor_students (supervisor_user_id, student_user_id, assigned_at) VALUES
			(9, 3, '2026-09-01 08:00:00');
	`)
	if err != nil {
		t.Fatal(err)
	}
	t.Setenv("SIS_FEED_API_KEY", "test-feed-key")

	for _, query := range []string{"", "?login=studentone"} {
		response := requestProgramFeed(router, query, "Bearer test-feed-key")
		var feed struct {
			Members []db.ProgramMember `json:"members"`
		}
		if err := json.NewDecoder(response.Body).Decode(&feed); err != nil {
			t.Fatal(err)
		}
		var found []db.ProgramMember
		for _, m := range feed.Members {
			if m.Login == "studentone" {
				found = append(found, m)
			}
		}
		if len(found) != 1 {
			t.Fatalf("query %q: studentone appears %d times", query, len(found))
		}
		m := found[0]
		if strings.Join(m.Roles, ",") != "supervisor,student" ||
			strings.Join(m.Supervisors, ",") != "supervisor" ||
			strings.Join(m.Supervisees, ",") != "studenttwo" ||
			m.Cohort != "cohort-a" ||
			m.AssignedAt == nil || m.AssignedAt.Format(time.RFC3339) != "2026-09-01T08:00:00Z" {
			t.Fatalf("query %q: merged member = %#v", query, m)
		}
	}
}

func TestSISProgramMembersToleratesBadAssignedAt(t *testing.T) {
	conn, router := newProgramFeedTestRouter(t)
	defer conn.Close()
	seedProgramFeed(t, conn)
	if _, err := conn.Exec(`UPDATE supervisor_students SET assigned_at = 'not a date' WHERE student_user_id = 3`); err != nil {
		t.Fatal(err)
	}
	t.Setenv("SIS_FEED_API_KEY", "test-feed-key")

	response := requestProgramFeed(router, "?login=studenttwo", "Bearer test-feed-key")
	if response.Code != http.StatusOK {
		t.Fatalf("status = %d: %s", response.Code, response.Body.String())
	}
	var feed struct {
		Members []db.ProgramMember `json:"members"`
	}
	if err := json.NewDecoder(response.Body).Decode(&feed); err != nil {
		t.Fatal(err)
	}
	if len(feed.Members) != 1 || feed.Members[0].AssignedAt != nil || !feed.Members[0].Active {
		t.Fatalf("members = %#v", feed.Members)
	}
}
