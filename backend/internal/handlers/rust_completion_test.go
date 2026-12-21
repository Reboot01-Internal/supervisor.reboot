package handlers

import (
	"database/sql"
	"os"
	"testing"
	"time"
)

func TestRustPassDatesRequiresVerifiedFinalProject(t *testing.T) {
	now := time.Date(2026, 12, 21, 12, 0, 0, 0, time.UTC)
	pass, fail := 1.0, 0.5
	const day = "2026-12-20T10:00:00Z"
	records := []piscineProgressRecord{
		{Login: "PASSED", Path: "/bahrain/bh-module/0-shell", Grade: &pass, Done: true, UpdatedAt: day},
		{Login: "passed", Path: "/bahrain/bh-module/0-shell", Grade: &fail, Done: true, UpdatedAt: day},
		{Login: "working", Path: "/bahrain/bh-module/0-shell", Grade: &pass, Done: false, UpdatedAt: day},
		{Login: "failed", Path: "/bahrain/bh-module/0-shell", Grade: &fail, Done: true, UpdatedAt: day},
		{Login: "unknown", Path: "/bahrain/bh-module/0-shell", Done: true, UpdatedAt: day},
		{Login: "other", Path: "/bahrain/bh-module/localhost", Grade: &pass, Done: true, UpdatedAt: day},
		{Login: "piscine", Path: "/bahrain/bh-module/piscine-rust/0-shell", Grade: &pass, Done: true, UpdatedAt: day},
		{Login: "bad-date", Path: "/bahrain/bh-module/0-shell", Grade: &pass, Done: true},
		{Login: "future", Path: "/bahrain/bh-module/0-shell", Grade: &pass, Done: true, UpdatedAt: "2026-12-22T10:00:00Z"},
	}
	got := rustPassDates(records, now)
	if len(got) != 1 || got["passed"].Format(time.RFC3339) != day {
		t.Fatalf("unexpected passes: %+v", got)
	}
}

func TestRustAutoCompletionAndReactivation(t *testing.T) {
	c, err := sql.Open("sqlite3", ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer c.Close()
	c.SetMaxOpenConns(1)
	_, err = c.Exec(`
	CREATE TABLE users(id INTEGER PRIMARY KEY,nickname TEXT,role TEXT,is_active INTEGER,created_at TEXT DEFAULT '2020-01-01');
	CREATE TABLE user_roles(user_id INTEGER,role TEXT);
	CREATE TABLE supervisor_students(student_user_id INTEGER,supervisor_user_id INTEGER);
	INSERT INTO users(id,nickname,role,is_active) VALUES (1,'mentor','supervisor',1),(2,'pass','student',1),(3,'override','student',1),(4,'staff','student',1),(5,'unassigned','student',1),(6,'legacy-inactive','student',0),(7,'manual','student',0);
	INSERT INTO supervisor_students VALUES(2,1),(3,1),(4,1),(6,1),(7,1);
	INSERT INTO user_roles VALUES(4,'supervisor');
	`)
	if err != nil {
		t.Fatal(err)
	}
	migration, err := os.ReadFile("../../migrations/029_rust_achievements.sql")
	if err != nil {
		t.Fatal(err)
	}
	if _, err = c.Exec(string(migration)); err != nil {
		t.Fatal(err)
	}
	if _, err = c.Exec(`INSERT INTO rust_completion_overrides VALUES(3);
   INSERT INTO rust_completion_achievements(student_user_id,source,recorded_at) VALUES(7,'manual','2026-12-01T10:00:00Z');
   INSERT INTO rust_completion_supervisors VALUES(7,1)`); err != nil {
		t.Fatal(err)
	}
	a := &API{conn: c}
	passed := time.Now().AddDate(0, -2, 0)
	for i, login := range []string{"pass", "override", "staff", "unassigned", "legacy-inactive", "manual"} {
		if err = a.applyRustPass(int64(i+2), login, passed); err != nil {
			t.Fatal(err)
		}
	}
	checkCount := func(query string, want int) {
		t.Helper()
		var count int
		if err := c.QueryRow(query).Scan(&count); err != nil || count != want {
			t.Fatalf("%s: got %d, want %d (%v)", query, count, want, err)
		}
	}
	checkCount("SELECT COUNT(*) FROM users WHERE is_active=0 AND id=2", 1)
	checkCount("SELECT COUNT(*) FROM users WHERE is_active=0 AND id<>2", 2)
	checkCount("SELECT COUNT(*) FROM rust_completion_achievements WHERE student_user_id IN (3,6,7) AND source='verified' AND passed_at<>''", 3)
	checkCount("SELECT COUNT(*) FROM rust_completion_achievements WHERE student_user_id=7 AND recorded_at='2026-12-01T10:00:00Z'", 1)
	checkCount("SELECT COUNT(*) FROM rust_completion_supervisors WHERE student_user_id=7 AND supervisor_user_id=1", 1)
	checkCount("SELECT COUNT(*) FROM user_status_history WHERE user_id=6", 1)
	checkCount("SELECT COUNT(*) FROM users WHERE id=3 AND is_active=1", 1)
	checkCount("SELECT COUNT(*) FROM rust_completion_achievements WHERE student_user_id IN (4,5)", 0)
	checkCount("SELECT COUNT(*) FROM rust_completion_achievements WHERE student_user_id=2 AND source='verified' AND passed_at<>''", 1)
	checkCount("SELECT COUNT(*) FROM rust_completion_supervisors WHERE student_user_id=2 AND supervisor_user_id=1", 1)
	if _, err = c.Exec(`UPDATE users SET is_active=1 WHERE id=2; DELETE FROM supervisor_students WHERE student_user_id=2; INSERT INTO supervisor_students VALUES(2,99)`); err != nil {
		t.Fatal(err)
	}
	if err = a.applyRustPass(2, "pass", passed); err != nil {
		t.Fatal(err)
	}
	checkCount("SELECT COUNT(*) FROM users WHERE id=2 AND is_active=1", 1)
	checkCount("SELECT COUNT(*) FROM rust_completion_supervisors WHERE student_user_id=2 AND supervisor_user_id=1", 1)
	checkCount("SELECT COUNT(*) FROM user_status_history WHERE user_id=2", 3)
	// Migrations run on every startup; they must not add duplicate baselines.
	if _, err = c.Exec(string(migration)); err != nil {
		t.Fatal(err)
	}
	checkCount("SELECT COUNT(*) FROM user_status_history WHERE user_id=2", 3)
}
