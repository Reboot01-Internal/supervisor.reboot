package main

import (
	"database/sql"
	"os"
	"testing"
)

// The one-off migration changes exactly the recorded supervisor credit, and
// is safe to run again with the other startup migrations.
func TestHasanAbbasRustCreditCorrection(t *testing.T) {
	migration, err := os.ReadFile("../../migrations/031_correct_haabbas_rust_credit.sql")
	if err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		name, pass                        string
		previousRecipient, duplicateLogin bool
		wantApplied                       bool
	}{
		{"transfer", "2026-11-18T08:30:00Z", false, false, true},
		{"already credited to Ahmed", "2026-11-18T08:30:00Z", true, false, true},
		{"wrong award date", "2026-11-19T08:30:00Z", false, false, false},
		{"duplicate login", "2026-11-18T08:30:00Z", false, true, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			conn, err := sql.Open("sqlite3", ":memory:")
			if err != nil {
				t.Fatal(err)
			}
			defer conn.Close()
			conn.SetMaxOpenConns(1)
			exec := func(query string, args ...any) {
				t.Helper()
				if _, err := conn.Exec(query, args...); err != nil {
					t.Fatal(err)
				}
			}
			count := func(query string) int {
				t.Helper()
				var n int
				if err := conn.QueryRow(query).Scan(&n); err != nil {
					t.Fatal(err)
				}
				return n
			}
			exec(`CREATE TABLE users(id INTEGER PRIMARY KEY,nickname TEXT,role TEXT);
    CREATE TABLE user_roles(user_id INTEGER,role TEXT);
    CREATE TABLE app_settings(key TEXT PRIMARY KEY,value TEXT);
    CREATE TABLE rust_completion_achievements(student_user_id INTEGER PRIMARY KEY,source TEXT,passed_at TEXT,recorded_at TEXT);
    CREATE TABLE rust_completion_supervisors(student_user_id INTEGER,supervisor_user_id INTEGER,PRIMARY KEY(student_user_id,supervisor_user_id));
    CREATE TABLE supervisor_students(supervisor_user_id INTEGER,student_user_id INTEGER);
    INSERT INTO users VALUES(200,'haabbas','student'),(66,'nqasim','admin'),(57,'aaburowai','supervisor'),(201,'other','student'),(42,'another','supervisor');
    INSERT INTO supervisor_students VALUES(66,200),(42,201);
    INSERT INTO rust_completion_supervisors VALUES(200,66),(200,42),(201,66);
    INSERT INTO rust_completion_achievements VALUES(201,'verified','2026-11-18T08:30:00Z','2026-12-21T09:00:00Z');`)
			exec("INSERT INTO rust_completion_achievements VALUES(200,'verified',?,'2026-12-21T09:30:00Z')", tc.pass)
			if tc.previousRecipient {
				exec("INSERT INTO rust_completion_supervisors VALUES(200,57)")
			}
			if tc.duplicateLogin {
				exec("INSERT INTO users VALUES(202,'HAABBAS','student')")
			}
			exec(string(migration))
			exec(string(migration))
			if tc.wantApplied {
				if count("SELECT COUNT(*) FROM rust_completion_supervisors WHERE student_user_id=200 AND supervisor_user_id=57") != 1 ||
					count("SELECT COUNT(*) FROM rust_completion_supervisors WHERE student_user_id=200 AND supervisor_user_id=66") != 0 ||
					count("SELECT COUNT(*) FROM app_settings WHERE key='rust_credit_correction_20261221_haabbas'") != 1 {
					t.Fatal("correction not applied exactly once")
				}
				// A later intentional correction must not be undone on restart.
				exec("UPDATE rust_completion_supervisors SET supervisor_user_id=66 WHERE student_user_id=200 AND supervisor_user_id=57")
				exec(string(migration))
				if count("SELECT COUNT(*) FROM rust_completion_supervisors WHERE student_user_id=200 AND supervisor_user_id=66") != 1 {
					t.Fatal("one-time migration reapplied")
				}
			} else if count("SELECT COUNT(*) FROM app_settings") != 0 || count("SELECT COUNT(*) FROM rust_completion_supervisors WHERE student_user_id=200 AND supervisor_user_id=66") != 1 {
				t.Fatal("unsafe correction applied")
			}
			if count("SELECT COUNT(*) FROM supervisor_students") != 2 ||
				count("SELECT COUNT(*) FROM supervisor_students WHERE supervisor_user_id=66 AND student_user_id=200") != 1 ||
				count("SELECT COUNT(*) FROM rust_completion_supervisors WHERE student_user_id=201 AND supervisor_user_id=66") != 1 ||
				count("SELECT COUNT(*) FROM rust_completion_supervisors WHERE student_user_id=200 AND supervisor_user_id=42") != 1 {
				t.Fatal("unrelated records changed")
			}
			var pass, source, recorded string
			if err := conn.QueryRow("SELECT passed_at,source,recorded_at FROM rust_completion_achievements WHERE student_user_id=200").Scan(&pass, &source, &recorded); err != nil || pass != tc.pass || source != "verified" || recorded != "2026-12-21T09:30:00Z" {
				t.Fatal("award evidence changed")
			}
		})
	}
}
