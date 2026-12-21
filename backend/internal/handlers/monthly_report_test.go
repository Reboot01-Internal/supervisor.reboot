package handlers

import (
	"database/sql"
	"encoding/json"
	_ "github.com/mattn/go-sqlite3"
	"net/http/httptest"
	"os"
	"testing"
)

func TestMonthlyReportBoundariesAndEvidence(t *testing.T) {
	conn, err := sql.Open("sqlite3", ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	conn.SetMaxOpenConns(1)
	_, err = conn.Exec(`
 CREATE TABLE users(id INTEGER,full_name TEXT,role TEXT,is_active INTEGER,nickname TEXT DEFAULT '',created_at TEXT DEFAULT '2020-01-01');
 CREATE TABLE user_roles(user_id INTEGER,role TEXT);
 CREATE TABLE supervisor_files(id INTEGER,supervisor_user_id INTEGER);
 CREATE TABLE boards(id INTEGER,supervisor_file_id INTEGER,name TEXT);
 CREATE TABLE lists(id INTEGER,board_id INTEGER);
 CREATE TABLE cards(id INTEGER,list_id INTEGER,created_at TEXT);
 CREATE TABLE card_activity(card_id INTEGER,action TEXT,created_at TEXT);
 CREATE TABLE meetings(id INTEGER,starts_at TEXT,board_id INTEGER);
 CREATE TABLE meeting_participants(meeting_id INTEGER,user_id INTEGER,attendance_status TEXT);
 CREATE TABLE piscine_report_exclusions(student_user_id INTEGER,month TEXT,marked_by INTEGER,marked_at TEXT DEFAULT CURRENT_TIMESTAMP,resumed_at TEXT NOT NULL DEFAULT '',PRIMARY KEY(student_user_id,month));
 CREATE TABLE supervisor_students(supervisor_user_id INTEGER,student_user_id INTEGER,assigned_at TEXT DEFAULT '2020-01-01 00:00:00');
 CREATE TABLE board_members(board_id INTEGER,user_id INTEGER,added_at TEXT);
 INSERT INTO users(id,full_name,role,is_active) VALUES(1,'Admin','admin',1),(2,'Supervisor','supervisor',1),(3,'Talent','student',1),(4,'Inactive talent','student',0);
 INSERT INTO supervisor_files VALUES(1,2);
 INSERT INTO boards VALUES(10,1,'smart-road'),(11,1,'filler');
 INSERT INTO lists VALUES(20,10),(21,11);
 INSERT INTO cards VALUES(30,20,'2025-01-31 20:59:59'),(31,20,'2025-01-31 21:00:00'),(32,20,'2025-02-28 21:00:00');
 INSERT INTO card_activity VALUES(30,'status_done','2025-02-10 10:00:00'),(30,'status_done','2025-02-15 10:00:00'),(31,'card_updated','2025-02-10 10:00:00'),(32,'status_done','2025-02-28 21:00:00');
 INSERT INTO meetings VALUES(40,'2025-01-31T21:00:00Z',10),(41,'2025-02-28T21:00:00Z',11);
 INSERT INTO meeting_participants VALUES(40,3,'attended'),(41,3,'unknown');
 INSERT INTO supervisor_students(supervisor_user_id,student_user_id) VALUES(2,3),(2,4);
 INSERT INTO board_members VALUES(10,3,'2025-01-20 10:00:00'),(11,3,'2025-02-15 10:00:00');
 `)
	if err != nil {
		t.Fatal(err)
	}
	migration, err := os.ReadFile("../../migrations/029_rust_achievements.sql")
	if err != nil {
		t.Fatal(err)
	}
	if _, err = conn.Exec(string(migration)); err != nil {
		t.Fatal(err)
	}
	api := &API{conn: conn}
	w := httptest.NewRecorder()
	api.AdminMonthlyReport(w, httptest.NewRequest("GET", "/admin/reports/monthly?month=2025-02", nil))
	if w.Code != 200 {
		t.Fatalf("%d: %s", w.Code, w.Body.String())
	}
	var result struct {
		Tasks []struct {
			BoardID     int `json:"board_id"`
			Added, Done int
		}
		Participants []struct {
			MeetingID int `json:"meeting_id"`
			UserID    int `json:"user_id"`
		}
		Achievements []struct {
			SupervisorID int    `json:"supervisor_id"`
			StudentID    int    `json:"student_id"`
			Source       string `json:"source"`
		}
		Journeys []struct {
			Start, End string
			InPiscine  bool   `json:"in_piscine"`
			MarkedBy   string `json:"marked_by"`
		}
	}
	if err = json.Unmarshal(w.Body.Bytes(), &result); err != nil {
		t.Fatal(err)
	}
	if len(result.Tasks) != 2 || result.Tasks[0].Added != 1 || result.Tasks[0].Done != 1 || result.Tasks[1].Added != 0 || result.Tasks[1].Done != 0 {
		t.Fatalf("incorrect per-board counts: %+v", result.Tasks)
	}
	if len(result.Participants) != 1 || result.Participants[0].MeetingID != 40 || result.Participants[0].UserID != 3 {
		t.Fatalf("wrong participants: %+v", result.Participants)
	}
	if len(result.Journeys) != 1 || result.Journeys[0].Start != "smart-road" || result.Journeys[0].End != "filler" {
		t.Fatalf("wrong journey: %+v", result.Journeys)
	}
	if _, err = conn.Exec(`INSERT INTO piscine_report_exclusions(student_user_id,month,marked_by) VALUES(3,'2025-02',2)`); err != nil {
		t.Fatal(err)
	}
	w = httptest.NewRecorder()
	api.AdminMonthlyReport(w, httptest.NewRequest("GET", "/admin/reports/monthly?month=2025-02", nil))
	if w.Code != 200 {
		t.Fatal(w.Body.String())
	}
	if err = json.Unmarshal(w.Body.Bytes(), &result); err != nil {
		t.Fatal(err)
	}
	if !result.Journeys[0].InPiscine || result.Journeys[0].MarkedBy != "Supervisor" {
		t.Fatalf("Piscine mark not reported: %+v", result.Journeys)
	}
	w = httptest.NewRecorder()
	api.AdminMonthlyReport(w, httptest.NewRequest("GET", "/admin/reports/monthly?month=2025-03", nil))
	if err = json.Unmarshal(w.Body.Bytes(), &result); err != nil {
		t.Fatal(err)
	}
	if result.Journeys[0].InPiscine {
		t.Fatal("Piscine mark leaked into another month")
	}
	for _, month := range []string{"", "invalid", "2025-13", "2999-01"} {
		w = httptest.NewRecorder()
		api.AdminMonthlyReport(w, httptest.NewRequest("GET", "/admin/reports/monthly?month="+month, nil))
		if w.Code != 400 {
			t.Fatalf("month %q: %d", month, w.Code)
		}
	}

	// Supervisor 1 owns only board 10; attempts to select another supervisor are ignored.
	if _, err = conn.Exec(`UPDATE users SET role='supervisor' WHERE id=1;
 INSERT INTO supervisor_files VALUES(2,1);
 UPDATE boards SET supervisor_file_id=2 WHERE id=10;
 INSERT INTO supervisor_students(supervisor_user_id,student_user_id) VALUES(1,3),(1,4);
 INSERT INTO meetings VALUES(42,'2025-02-10T10:00:00Z',11);
 INSERT INTO meeting_participants VALUES(42,2,'attended');`); err != nil {
		t.Fatal(err)
	}
	w = httptest.NewRecorder()
	api.AdminMonthlyReport(w, httptest.NewRequest("GET", "/admin/reports/monthly?month=2025-02&supervisor_id=2", nil))
	if w.Code != 200 {
		t.Fatalf("supervisor report: %d %s", w.Code, w.Body.String())
	}
	if err = json.Unmarshal(w.Body.Bytes(), &result); err != nil {
		t.Fatal(err)
	}
	if len(result.Tasks) != 1 || result.Tasks[0].BoardID != 10 {
		t.Fatalf("leaked other boards: %+v", result.Tasks)
	}
	if len(result.Participants) != 1 || result.Participants[0].MeetingID != 40 || result.Participants[0].UserID != 3 {
		t.Fatalf("leaked other meeting participants: %+v", result.Participants)
	}
	if len(result.Journeys) != 1 {
		t.Fatalf("leaked other supervisor journeys: %+v", result.Journeys)
	}
	// Deactivation must not remove the talent from previous monthly reviews.
	if _, err = conn.Exec(`UPDATE users SET is_active=0 WHERE id=3;
	UPDATE user_status_history SET changed_at='2025-02-20T10:00:00Z' WHERE user_id=3 AND is_active=0;
	INSERT INTO rust_completion_achievements(student_user_id,source,recorded_at) VALUES(3,'manual','2025-02-20T10:00:00Z');
	INSERT INTO rust_completion_supervisors VALUES(3,1);`); err != nil {
		t.Fatal(err)
	}
	w = httptest.NewRecorder()
	api.AdminMonthlyReport(w, httptest.NewRequest("GET", "/admin/reports/monthly?month=2025-02", nil))
	if w.Code != 200 {
		t.Fatalf("inactive report: %d %s", w.Code, w.Body.String())
	}
	if err = json.Unmarshal(w.Body.Bytes(), &result); err != nil {
		t.Fatal(err)
	}
	if len(result.Journeys) != 1 {
		t.Fatalf("historical supervisee lost: %+v", result.Journeys)
	}
	if len(result.Achievements) != 1 || result.Achievements[0].SupervisorID != 1 || result.Achievements[0].StudentID != 3 {
		t.Fatalf("achievement missing: %+v", result.Achievements)
	}
	w = httptest.NewRecorder()
	api.AdminMonthlyReport(w, httptest.NewRequest("GET", "/admin/reports/monthly?month=2025-03", nil))
	if err = json.Unmarshal(w.Body.Bytes(), &result); err != nil {
		t.Fatal(err)
	}
	if len(result.Journeys) != 0 || len(result.Achievements) != 0 {
		t.Fatalf("inactive talent or achievement leaked into later month: %+v", result)
	}
	// Reactivation restores eligibility without altering assignments.
	if _, err = conn.Exec(`UPDATE users SET is_active=1 WHERE id=3;
	UPDATE user_status_history SET changed_at='2025-04-05T10:00:00Z' WHERE user_id=3 AND is_active=1 AND id=(SELECT MAX(id) FROM user_status_history WHERE user_id=3)`); err != nil {
		t.Fatal(err)
	}
	w = httptest.NewRecorder()
	api.AdminMonthlyReport(w, httptest.NewRequest("GET", "/admin/reports/monthly?month=2025-02", nil))
	if w.Code != 200 {
		t.Fatalf("reactivated report: %d", w.Code)
	}
	if err = json.Unmarshal(w.Body.Bytes(), &result); err != nil {
		t.Fatal(err)
	}
	if len(result.Journeys) != 1 || len(result.Achievements) != 1 {
		t.Fatalf("past effort or achievement lost after reactivation: %+v", result)
	}
	w = httptest.NewRecorder()
	api.AdminMonthlyReport(w, httptest.NewRequest("GET", "/admin/reports/monthly?month=2025-03", nil))
	if err = json.Unmarshal(w.Body.Bytes(), &result); err != nil {
		t.Fatal(err)
	}
	if len(result.Journeys) != 0 || len(result.Achievements) != 0 {
		t.Fatal("reactivating rewrote inactive month")
	}
	w = httptest.NewRecorder()
	api.AdminMonthlyReport(w, httptest.NewRequest("GET", "/admin/reports/monthly?month=2025-04", nil))
	if err = json.Unmarshal(w.Body.Bytes(), &result); err != nil {
		t.Fatal(err)
	}
	if len(result.Journeys) != 1 || len(result.Achievements) != 0 {
		t.Fatal("reactivated talent not eligible again, or crown duplicated")
	}
	if _, err = conn.Exec("UPDATE users SET role='student' WHERE id=1"); err != nil {
		t.Fatal(err)
	}
	w = httptest.NewRecorder()
	api.AdminMonthlyReport(w, httptest.NewRequest("GET", "/admin/reports/monthly?month=2025-02", nil))
	if w.Code != 403 {
		t.Fatalf("student access: %d", w.Code)
	}
}
