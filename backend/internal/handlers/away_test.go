package handlers

import (
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"
)

func TestAwayMeetingTargets(t *testing.T) {
	start := time.Date(2026, 12, 1, 0, 0, 0, 0, awayZone)
	end := start.AddDate(0, 1, 0)
	cases := []struct {
		name       string
		ranges     []awayRange
		want, days int
	}{
		{"none", nil, 4, 0},
		{"six days", []awayRange{{3, "2026-12-01", "2026-12-06"}}, 4, 6},
		{"week", []awayRange{{3, "2026-12-01", "2026-12-07"}}, 3, 7},
		{"two weeks", []awayRange{{3, "2026-12-01", "2026-12-14"}}, 2, 14},
		{"cross month", []awayRange{{3, "2026-11-20", "2026-12-07"}}, 3, 7},
		{"union overlap", []awayRange{{2, "2026-12-01", "2026-12-10"}, {3, "2026-12-06", "2026-12-14"}}, 2, 14},
		{"different person", []awayRange{{4, "2026-12-01", "2026-12-31"}}, 4, 0},
		{"few days remaining", []awayRange{{2, "2026-12-01", "2026-12-28"}}, 1, 28},
		{"fully away", []awayRange{{3, "2026-12-01", "2026-12-31"}}, 0, 31},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			target, days, available := awayMeetingTarget(4, start.UTC().Format(time.RFC3339), end, c.ranges, 2, 3)
			if target != c.want || days != c.days || available != 31-c.days {
				t.Fatalf("target=%d away=%d available=%d", target, days, available)
			}
		})
	}
}
func TestAwaySchedulePreservesAccountAndRejectsOverlap(t *testing.T) {
	conn, err := sql.Open("sqlite3", ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	conn.SetMaxOpenConns(1)
	if _, err = conn.Exec(`CREATE TABLE users(id INTEGER PRIMARY KEY, nickname TEXT, role TEXT, is_active INTEGER); INSERT INTO users VALUES(1,'admin','admin',1),(2,'supervisor','supervisor',1),(3,'talent','student',1);`); err != nil {
		t.Fatal(err)
	}
	migration, err := os.ReadFile("../../migrations/030_user_away_periods.sql")
	if err != nil {
		t.Fatal(err)
	}
	if _, err = conn.Exec(string(migration)); err != nil {
		t.Fatal(err)
	}
	a := &API{conn: conn}
	input := awayInput{UserID: 3, Start: "2026-12-03", End: "2026-12-16", Reason: "travel"}
	if err = a.saveAwayPeriod(1, "admin", input); err != nil {
		t.Fatal(err)
	}
	var active bool
	if err = conn.QueryRow("SELECT is_active FROM users WHERE id=3").Scan(&active); err != nil || !active {
		t.Fatalf("account status changed: %v %v", active, err)
	}
	if err = a.saveAwayPeriod(1, "admin", input); !errors.Is(err, errAwayOverlap) {
		t.Fatalf("overlap: %v", err)
	}
	input.UserID = 2
	if err = a.saveAwayPeriod(1, "admin", input); err != nil {
		t.Fatal(err)
	}
	input.Reason = "other"
	input.Details = ""
	if err = a.saveAwayPeriod(1, "admin", input); !errors.Is(err, errAwayInvalid) {
		t.Fatalf("empty custom reason: %v", err)
	}
	input = awayInput{ID: 1, UserID: 3, Start: "2026-12-04", End: "2026-12-17", Reason: "other", Details: "Family event"}
	if err = a.saveAwayPeriod(1, "admin", input); err != nil {
		t.Fatal(err)
	}
	if err = a.saveAwayPeriod(1, "admin", awayInput{ID: 1, Cancel: true}); err != nil {
		t.Fatal(err)
	}
	input.ID = 0
	if err = a.saveAwayPeriod(1, "admin", input); err != nil {
		t.Fatal(err)
	}
	var cancelled int
	if err = conn.QueryRow("SELECT COUNT(*) FROM user_away_periods WHERE cancelled_at<>''").Scan(&cancelled); err != nil || cancelled != 1 {
		t.Fatalf("cancelled history: %d %v", cancelled, err)
	}
}

func TestSupervisorAwaySchedulePermissions(t *testing.T) {
	school := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var request struct{ Variables map[string]string }
		if json.NewDecoder(r.Body).Decode(&request) != nil {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		login := request.Variables["login"]
		_ = json.NewEncoder(w).Encode(map[string]any{"data": map[string]any{"user": []map[string]string{{"login": login, "email": login + "@example.test"}}}})
	}))
	defer school.Close()
	t.Setenv("SCHOOL_URL", school.URL)
	conn, err := sql.Open("sqlite3", ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	conn.SetMaxOpenConns(1)
	exec := func(q string) {
		t.Helper()
		if _, err := conn.Exec(q); err != nil {
			t.Fatal(err)
		}
	}
	exec(`CREATE TABLE users(id INTEGER PRIMARY KEY,full_name TEXT,email TEXT,nickname TEXT,role TEXT,is_active INTEGER);
 CREATE TABLE supervisor_students(supervisor_user_id INTEGER,student_user_id INTEGER);
 INSERT INTO users VALUES
 (1,'Admin','admin@example.test','admin','admin',1),
 (2,'First','first@example.test','first','supervisor',1),
 (3,'Second','second@example.test','second','supervisor',1),
 (4,'Talent','talent@example.test','talent','student',1),
 (5,'Other talent','other@example.test','other','student',1);
 INSERT INTO supervisor_students VALUES(2,4),(3,5);`)
	migration, err := os.ReadFile("../../migrations/030_user_away_periods.sql")
	if err != nil {
		t.Fatal(err)
	}
	exec(string(migration))
	a := &API{conn: conn}
	call := func(login, method, path, body string, want int) []byte {
		t.Helper()
		r := httptest.NewRequest(method, path, strings.NewReader(body))
		payload, _ := json.Marshal(map[string]string{"sub": login})
		r.Header.Set("Authorization", "Bearer header."+base64.RawURLEncoding.EncodeToString(payload)+".signature")
		// A forged admin header must never widen the verified actor's permissions.
		r.Header.Set("X-User-Role", "admin")
		r.Header.Set("X-User-Email", "admin@example.test")
		w := httptest.NewRecorder()
		a.AwayPeriods(w, r)
		if w.Code != want {
			t.Fatalf("%s %s as %s: got %d want %d: %s", method, path, login, w.Code, want, w.Body.String())
		}
		return w.Body.Bytes()
	}
	const path = "/admin/away"
	const month = path + "?month=2026-12"
	post := func(login, body string, want int) { t.Helper(); call(login, "POST", path, body, want) }
	get := func(login, url string) []awayRecord {
		t.Helper()
		var records []awayRecord
		if err := json.Unmarshal(call(login, "GET", url, "", 200), &records); err != nil {
			t.Fatal(err)
		}
		return records
	}
	post("admin", `{"user_id":4,"start_date":"2026-12-01","end_date":"2026-12-03","reason":"medical","details":"Private admin note"}`, 200)
	post("second", `{"user_id":5,"start_date":"2026-12-05","end_date":"2026-12-07","reason":"travel"}`, 200)
	for _, url := range []string{month, path + "?user_id=4"} {
		records := get("first", url)
		if len(records) != 1 || records[0].UserID != 4 || records[0].Reason != "private" || records[0].Details != "" || records[0].CanManage {
			t.Fatalf("incorrect scoped read: %+v", records)
		}
	}
	for _, id := range []int{1, 2, 3, 5} {
		call("first", "GET", fmt.Sprintf("%s?user_id=%d", path, id), "", 403)
		post("first", fmt.Sprintf(`{"user_id":%d,"start_date":"2026-12-08","end_date":"2026-12-14","reason":"travel"}`, id), 403)
	}
	call("talent", "GET", path+"?user_id=4", "", 403)
	post("talent", `{"user_id":4,"start_date":"2026-12-08","end_date":"2026-12-14","reason":"travel"}`, 403)
	post("first", `{"user_id":4,"start_date":"2026-12-02","end_date":"2026-12-03","reason":"travel"}`, 409)
	post("first", `{"user_id":4,"start_date":"2026-12-08","end_date":"2026-12-14","reason":"travel","details":"Supervisor note"}`, 200)
	records := get("first", path+"?user_id=4")
	if len(records) != 2 || records[0].CanManage || !records[1].CanManage || records[1].Reason != "travel" || records[1].Details != "Supervisor note" {
		t.Fatalf("incorrect profile history: %+v", records)
	}
	records = get("admin", month)
	if len(records) != 3 || records[0].Details != "Private admin note" || records[2].Details != "Supervisor note" || !records[2].CanManage {
		t.Fatalf("incorrect admin access: %+v", records)
	}
	for _, id := range []int{1, 2} {
		post("first", fmt.Sprintf(`{"id":%d,"user_id":4,"start_date":"2026-12-10","end_date":"2026-12-11","reason":"travel"}`, id), 403)
		post("first", fmt.Sprintf(`{"id":%d,"cancel":true}`, id), 403)
	}
	post("first", `{"id":3,"user_id":5,"start_date":"2026-12-08","end_date":"2026-12-14","reason":"travel"}`, 403)
	post("first", `{"id":3,"user_id":4,"start_date":"2026-12-09","end_date":"2026-12-15","reason":"personal"}`, 200)
	post("first", `{"user_id":4,"start_date":"2026-12-18","end_date":"2026-12-20","reason":"other","details":"Family event"}`, 200)
	post("first", `{"id":4,"cancel":true}`, 200)
	var active bool
	var creator, canceller int
	if err := conn.QueryRow("SELECT is_active FROM users WHERE id=4").Scan(&active); err != nil || !active {
		t.Fatalf("account status changed: %v %v", active, err)
	}
	if err := conn.QueryRow("SELECT created_by,cancelled_by FROM user_away_periods WHERE id=4 AND cancelled_at<>''").Scan(&creator, &canceller); err != nil || creator != 2 || canceller != 2 {
		t.Fatalf("missing audit trail: %d %d %v", creator, canceller, err)
	}
	exec("UPDATE supervisor_students SET supervisor_user_id=3 WHERE student_user_id=4")
	call("first", "GET", path+"?user_id=4", "", 403)
	post("first", `{"id":3,"cancel":true}`, 403)
	post("first", `{"user_id":4,"start_date":"2026-12-18","end_date":"2026-12-20","reason":"travel"}`, 403)
	if records := get("first", month); len(records) != 0 {
		t.Fatalf("former assignment still visible: %+v", records)
	}
	records = get("second", path+"?user_id=4")
	if len(records) != 2 || records[1].Reason != "private" || records[1].Details != "" || records[1].CanManage || records[1].Start != "2026-12-09" {
		t.Fatalf("incorrect reassigned history: %+v", records)
	}
	post("second", `{"id":3,"cancel":true}`, 403)
	post("admin", `{"id":3,"cancel":true}`, 200)
}
