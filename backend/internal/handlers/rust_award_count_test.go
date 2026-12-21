package handlers

import (
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"strconv"
	"strings"
	"testing"

	"taskflow/internal/models"
)

func TestSupervisorRustAchievementCountsRemainAcrossMonthsAndReassignments(t *testing.T) {
	conn, err := sql.Open("sqlite3", "file:rust_award_count_test?mode=memory&cache=shared&_foreign_keys=on")
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	conn.SetMaxOpenConns(4)
	exec := func(query string) {
		t.Helper()
		if _, err := conn.Exec(query); err != nil {
			t.Fatal(err)
		}
	}
	for _, file := range []string{"001_init.sql", "005_supervisor_assignments.sql", "015_user_roles.sql", "029_rust_achievements.sql"} {
		migration, err := os.ReadFile("../../migrations/" + file)
		if err != nil {
			t.Fatal(err)
		}
		exec(string(migration))
	}
	exec(`INSERT INTO users(id,full_name,email,password_hash,role,nickname,cohort,is_active) VALUES
 (1,'Admin','admin@example.test','','admin','admin','',1),
 (2,'First supervisor','first@example.test','','supervisor','first','',1),
 (3,'Second supervisor','second@example.test','','supervisor','second','',1),
 (4,'No awards','noawards@example.test','','supervisor','noawards','',1),
 (5,'Verified talent','verified@example.test','','student','verified','',0),
 (6,'Manual talent','manual@example.test','','student','manual','',1),
 (7,'Not completed','uncompleted@example.test','','student','uncompleted','',1),
 (8,'Admin supervisor','dual@example.test','','admin','dual','',1);
 INSERT INTO user_roles(user_id,role) VALUES(8,'supervisor');
 INSERT INTO supervisor_students(supervisor_user_id,student_user_id) VALUES(2,5),(2,6),(3,5),(8,5),(2,7);
 INSERT INTO rust_completion_achievements(student_user_id,source,passed_at,recorded_at) VALUES(5,'verified','2025-02-11T10:00:00Z','2025-02-12T10:00:00Z');
 INSERT INTO rust_completion_supervisors VALUES(5,2),(5,3),(5,8);`)
	a := &API{conn: conn}
	change := func(active bool) {
		t.Helper()
		body, _ := json.Marshal(map[string]any{"user_id": 6, "is_active": active})
		w := httptest.NewRecorder()
		a.UpdateUserStatus(w, httptest.NewRequest("POST", "/admin/users/status", strings.NewReader(string(body))))
		if w.Code != 200 {
			t.Fatalf("status update failed: %d %s", w.Code, w.Body.String())
		}
	}
	change(false) // Manual completion earns a second crown.
	change(true)
	change(false) // Repeating a completion never duplicates the award.
	change(true)
	exec(`DELETE FROM supervisor_students WHERE supervisor_user_id=2;
 INSERT INTO supervisor_students(supervisor_user_id,student_user_id) VALUES(3,6),(3,7);
 UPDATE users SET is_active=1 WHERE id=5;
 UPDATE users SET is_active=0 WHERE id=2;`)
	// Counts are historical (including inactive supervisors and reactivated talents),
	// and identical across the directory's all and supervisor filters.
	for _, filter := range []string{"all", "supervisor"} {
		w := httptest.NewRecorder()
		a.AdminSearchUsers(w, httptest.NewRequest("GET", "/admin/users?role="+filter+"&include_inactive=1", nil))
		if w.Code != 200 {
			t.Fatalf("directory failed: %d %s", w.Code, w.Body.String())
		}
		var users []models.User
		if err := json.Unmarshal(w.Body.Bytes(), &users); err != nil {
			t.Fatal(err)
		}
		want := map[int64]int64{2: 2, 3: 1, 4: 0, 8: 1}
		for _, u := range users {
			if u.Role == "supervisor" {
				if count, ok := want[u.ID]; !ok || u.RustCompletionCount != count {
					t.Fatalf("unexpected supervisor count: %+v", u)
				}
				delete(want, u.ID)
			} else if u.RustCompletionCount != 0 {
				t.Fatalf("non-supervisor has supervisor credit: %+v", u)
			}
		}
		if len(want) != 0 {
			t.Fatalf("missing supervisors: %v", want)
		}
	}
	// Profiles use the same retained credits even when the supervisor's current
	// assigned students differ. Dual-role administrators also get their credit.
	for _, tc := range []struct {
		path, email string
		want        int64
	}{
		{"/admin/profile/summary?user_id=2", "", 2},
		{"/admin/profile/summary?user_id=3", "", 1},
		{"/admin/profile/summary?user_id=4", "", 0},
		{"/admin/profile/summary?user_id=8", "", 1},
		{"/admin/profile/summary", "second@example.test", 1},
	} {
		w := httptest.NewRecorder()
		r := httptest.NewRequest("GET", tc.path, nil)
		if tc.email != "" {
			r.Header.Set("X-User-Email", tc.email)
		}
		a.ProfileSummary(w, r)
		if w.Code != 200 {
			t.Fatalf("profile failed: %d %s", w.Code, w.Body.String())
		}
		var profile profileSummaryResp
		if err := json.Unmarshal(w.Body.Bytes(), &profile); err != nil {
			t.Fatal(err)
		}
		if profile.Supervisor == nil || profile.Supervisor.RustCompletionCount != tc.want {
			t.Fatalf("wrong profile count: %+v", profile.Supervisor)
		}
	}
	// The drill-down is backed by exactly the same lifetime credit. Reassigned
	// and reactivated talents remain visible, but a former supervisor cannot
	// follow a link into an otherwise unauthorized talent profile.
	school := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var req struct{ Variables map[string]string }
		if json.NewDecoder(r.Body).Decode(&req) != nil {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		login := req.Variables["login"]
		_ = json.NewEncoder(w).Encode(map[string]any{"data": map[string]any{"user": []map[string]string{{"login": login, "email": login + "@example.test"}}}})
	}))
	defer school.Close()
	t.Setenv("SCHOOL_URL", school.URL)
	get := func(login string, id int64, want int) []rustAwardDetail {
		t.Helper()
		r := httptest.NewRequest("GET", "/admin/supervisors/rust-achievements?supervisor_id="+strconv.FormatInt(id, 10), nil)
		if login != "" {
			payload, _ := json.Marshal(map[string]string{"sub": login})
			r.Header.Set("Authorization", "Bearer header."+base64.RawURLEncoding.EncodeToString(payload)+".signature")
		}
		// Forged legacy headers must not increase access.
		r.Header.Set("X-User-Email", "admin@example.test")
		r.Header.Set("X-User-Role", "admin")
		w := httptest.NewRecorder()
		a.SupervisorRustAchievements(w, r)
		if w.Code != want {
			t.Fatalf("achievement list as %s: got %d want %d: %s", login, w.Code, want, w.Body.String())
		}
		if want != 200 {
			return nil
		}
		var awards []rustAwardDetail
		if err := json.Unmarshal(w.Body.Bytes(), &awards); err != nil {
			t.Fatal(err)
		}
		return awards
	}
	awards := get("admin", 2, 200)
	if len(awards) != 2 || awards[0].StudentID != 6 || awards[0].Source != "manual" || !awards[0].CanViewProfile ||
		awards[1].StudentID != 5 || awards[1].Source != "verified" || awards[1].CompletionDate != "2025-02-11T10:00:00.000Z" || awards[1].Nickname != "verified" || !awards[1].CanViewProfile {
		t.Fatalf("unexpected detail list: %+v", awards)
	}
	if len(get("admin", 4, 200)) != 0 || len(get("admin", 8, 200)) != 1 {
		t.Fatal("empty or dual-role achievement list is incorrect")
	}
	get("admin", 7, 404)
	get("admin", 0, 400)
	get("first", 2, 403) // inactive supervisor
	get("second", 2, 403)
	get("verified", 3, 403)
	get("", 2, 403)
	exec("UPDATE users SET is_active=1 WHERE id=2")
	awards = get("first", 2, 200)
	if len(awards) != 2 || awards[0].CanViewProfile || awards[1].CanViewProfile {
		t.Fatalf("historical profiles incorrectly accessible: %+v", awards)
	}
	awards = get("second", 3, 200)
	if len(awards) != 1 || awards[0].StudentID != 5 || !awards[0].CanViewProfile {
		t.Fatalf("incorrect own achievements: %+v", awards)
	}

}
