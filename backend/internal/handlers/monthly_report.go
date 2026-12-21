package handlers

import (
	"net/http"
	"taskflow/internal/db"
	"time"
)

// AdminMonthlyReport returns dated evidence, not inferred historical task states.
func (a *API) AdminMonthlyReport(w http.ResponseWriter, r *http.Request) {
	actor := actorID(r, a.conn)
	admin, err := db.UserHasRole(a.conn, actor, "admin")
	if err != nil {
		writeErr(w, 403, "report access required")
		return
	}
	supervisor, err := db.UserHasRole(a.conn, actor, "supervisor")
	if err != nil || (!admin && !supervisor) {
		writeErr(w, 403, "report access required")
		return
	}
	// Administrators review everyone; supervisors can only review their own evidence.
	scope := actor
	if admin {
		scope = 0
	}
	zone := time.FixedZone("Asia/Bahrain", 3*60*60)
	start, err := time.ParseInLocation("2006-01", r.URL.Query().Get("month"), zone)
	if err != nil || start.After(time.Now()) {
		writeErr(w, 400, "invalid month")
		return
	}
	end := start.AddDate(0, 1, 0)
	piscineWarning := ""
	if admin && r.URL.Query().Get("sync") == "1" {
		if err := a.syncRustCompletions(r.Context()); err != nil {
			piscineWarning = "0-shell passing results could not be refreshed. Previously verified Rust achievements are retained; use Sync to retry."
		}
	}
	if err := a.syncPiscineExclusions(r.Context(), scope, 0); err != nil {
		if piscineWarning != "" {
			piscineWarning += " "
		}
		piscineWarning += "Piscine pass dates could not be refreshed. Unresolved marks remain excluded; use Sync to retry."
	}
	ranges, err := a.monthlyAwayRanges(start, end, scope)
	if err != nil {
		writeErr(w, 500, "could not load away periods")
		return
	}
	from, to := start.UTC().Format(time.RFC3339), end.UTC().Format(time.RFC3339)
	type Evidence struct {
		SupervisorID int64 `json:"supervisor_id"`
		BoardID      int64 `json:"board_id"`
		Added        int   `json:"added"`
		Done         int   `json:"done"`
	}
	evidence := []Evidence{}
	rows, err := a.conn.Query(`SELECT sf.supervisor_user_id,b.id,
 (SELECT COUNT(*) FROM cards c JOIN lists l ON l.id=c.list_id WHERE l.board_id=b.id AND datetime(c.created_at)>=datetime(?) AND datetime(c.created_at)<datetime(?)),
 (SELECT COUNT(DISTINCT ca.card_id) FROM card_activity ca JOIN cards c ON c.id=ca.card_id JOIN lists l ON l.id=c.list_id WHERE l.board_id=b.id AND ca.action='status_done' AND datetime(ca.created_at)>=datetime(?) AND datetime(ca.created_at)<datetime(?))
 FROM boards b JOIN supervisor_files sf ON sf.id=b.supervisor_file_id WHERE (?=0 OR sf.supervisor_user_id=?)`, from, to, from, to, scope, scope)
	if err != nil {
		writeErr(w, 500, "could not load task evidence")
		return
	}
	for rows.Next() {
		var e Evidence
		if err = rows.Scan(&e.SupervisorID, &e.BoardID, &e.Added, &e.Done); err != nil {
			break
		}
		evidence = append(evidence, e)
	}
	if err == nil {
		err = rows.Err()
	}
	rows.Close()
	if err != nil {
		writeErr(w, 500, "could not read task evidence")
		return
	}
	type Participant struct {
		supervisorID int64
		MeetingID    int64  `json:"meeting_id"`
		UserID       int64  `json:"user_id"`
		Name         string `json:"name"`
		Attendance   string `json:"attendance"`
	}
	participants := []Participant{}
	rows, err = a.conn.Query(`SELECT sf.supervisor_user_id,mp.meeting_id,mp.user_id,u.full_name,mp.attendance_status FROM meeting_participants mp JOIN users u ON u.id=mp.user_id JOIN meetings m ON m.id=mp.meeting_id JOIN boards b ON b.id=m.board_id JOIN supervisor_files sf ON sf.id=b.supervisor_file_id WHERE (?=0 OR sf.supervisor_user_id=?) AND datetime(m.starts_at)>=datetime(?) AND datetime(m.starts_at)<datetime(?) ORDER BY u.full_name`, scope, scope, from, to)
	if err != nil {
		writeErr(w, 500, "could not load participants")
		return
	}
	for rows.Next() {
		var p Participant
		if err = rows.Scan(&p.supervisorID, &p.MeetingID, &p.UserID, &p.Name, &p.Attendance); err != nil {
			break
		}
		participants = append(participants, p)
	}
	if err == nil {
		err = rows.Err()
	}
	rows.Close()
	if err != nil {
		writeErr(w, 500, "could not read participants")
		return
	}
	type BoardMember struct {
		BoardID int64  `json:"board_id"`
		UserID  int64  `json:"user_id"`
		AddedAt string `json:"added_at"`
	}
	members := []BoardMember{}
	rows, err = a.conn.Query(`SELECT bm.board_id,bm.user_id,bm.added_at FROM board_members bm JOIN boards b ON b.id=bm.board_id JOIN supervisor_files sf ON sf.id=b.supervisor_file_id JOIN users u ON u.id=bm.user_id WHERE u.role='student' AND datetime(bm.added_at)<datetime(?) AND (?=0 OR sf.supervisor_user_id=?)`, to, scope, scope)
	if err != nil {
		writeErr(w, 500, "could not load board members")
		return
	}
	for rows.Next() {
		var m BoardMember
		if err = rows.Scan(&m.BoardID, &m.UserID, &m.AddedAt); err != nil {
			break
		}
		members = append(members, m)
	}
	if err == nil {
		err = rows.Err()
	}
	rows.Close()
	if err != nil {
		writeErr(w, 500, "could not read board members")
		return
	}
	type Journey struct {
		OriginalMeetingTarget int    `json:"original_meeting_target"`
		AwayDays              int    `json:"away_days"`
		AvailableDays         int    `json:"available_days"`
		AssignedAt            string `json:"assigned_at"`
		PiscineResumedAt      string `json:"piscine_resumed_at"`
		EligibleFrom          string `json:"eligible_from"`
		MeetingTarget         int    `json:"meeting_target"`
		SupervisorID          int64  `json:"supervisor_id"`
		ID                    int64  `json:"id"`
		Name                  string `json:"name"`
		Start                 string `json:"start"`
		End                   string `json:"end"`
		InPiscine             bool   `json:"in_piscine"`
		MarkedBy              string `json:"marked_by"`
		MarkedAt              string `json:"marked_at"`
	}
	journeys := []Journey{}
	type assignment struct{ supervisorID, studentID int64 }
	deferredAssignments := make(map[assignment]bool)
	rows, err = a.conn.Query(`SELECT ss.supervisor_user_id,u.id,u.full_name,
 COALESCE((SELECT b.name FROM board_members bm JOIN boards b ON b.id=bm.board_id WHERE bm.user_id=u.id AND datetime(bm.added_at)<datetime(?) ORDER BY datetime(bm.added_at) DESC,b.id DESC LIMIT 1),''),
 COALESCE((SELECT b.name FROM board_members bm JOIN boards b ON b.id=bm.board_id WHERE bm.user_id=u.id AND datetime(bm.added_at)<datetime(?) ORDER BY datetime(bm.added_at) DESC,b.id DESC LIMIT 1),'')
  , pe.student_user_id IS NOT NULL AND (pe.resumed_at='' OR datetime(pe.resumed_at)>=datetime(?)),COALESCE(marker.full_name,''),COALESCE(pe.marked_at,''),ss.assigned_at,COALESCE(pe.resumed_at,'')
 FROM supervisor_students ss JOIN users u ON u.id=ss.student_user_id LEFT JOIN rust_completion_achievements ra ON ra.student_user_id=u.id LEFT JOIN piscine_report_exclusions pe ON pe.student_user_id=u.id AND pe.month=? LEFT JOIN users marker ON marker.id=pe.marked_by WHERE datetime(ss.assigned_at)<datetime(?) AND (?=0 OR ss.supervisor_user_id=?)
 AND EXISTS (
   SELECT 1 FROM user_status_history h
   WHERE h.user_id=u.id AND h.is_active=1 AND julianday(h.changed_at)<julianday(?)
   AND COALESCE((SELECT julianday(n.changed_at) FROM user_status_history n WHERE n.user_id=h.user_id AND n.id>h.id ORDER BY n.id LIMIT 1),julianday('9999-12-31'))
       > MAX(julianday(?),julianday(ss.assigned_at))
   AND (ra.source IS NULL OR ra.source<>'verified' OR julianday(ra.passed_at) IS NULL
        OR julianday(ra.passed_at)>=julianday(?)
        OR (julianday(h.changed_at)>julianday(ra.passed_at)
            AND EXISTS(SELECT 1 FROM user_status_history prior WHERE prior.user_id=h.user_id AND prior.id<h.id AND prior.is_active=0)))
 ) ORDER BY u.full_name`, from, to, to, start.Format("2006-01"), to, scope, scope, to, from, from)
	if err != nil {
		writeErr(w, 500, "could not load talent journey")
		return
	}
	for rows.Next() {
		var j Journey
		if err = rows.Scan(&j.SupervisorID, &j.ID, &j.Name, &j.Start, &j.End, &j.InPiscine, &j.MarkedBy, &j.MarkedAt, &j.AssignedAt, &j.PiscineResumedAt); err != nil {
			break
		}
		var deferred bool
		j.EligibleFrom, j.MeetingTarget, deferred = meetingEligibility(start, end, j.AssignedAt, j.PiscineResumedAt, j.InPiscine)
		if deferred {
			deferredAssignments[assignment{j.SupervisorID, j.ID}] = true
			continue
		}
		j.OriginalMeetingTarget = j.MeetingTarget
		j.MeetingTarget, j.AwayDays, j.AvailableDays = awayMeetingTarget(j.MeetingTarget, j.EligibleFrom, end, ranges, j.SupervisorID, j.ID)
		journeys = append(journeys, j)
	}
	if err == nil {
		err = rows.Err()
	}
	rows.Close()
	if err != nil {
		writeErr(w, 500, "could not read talent journey")
		return
	}
	// Achievements are dated and attributed independently of current assignments.
	type Achievement struct {
		SupervisorID       int64  `json:"supervisor_id"`
		SupervisorName     string `json:"supervisor_name"`
		SupervisorNickname string `json:"supervisor_nickname"`
		StudentID          int64  `json:"student_id"`
		Name               string `json:"name"`
		RecordedAt         string `json:"recorded_at"`
		Source             string `json:"source"`
		PassedAt           string `json:"passed_at"`
	}
	achievements := []Achievement{}
	rows, err = a.conn.Query(`SELECT rs.supervisor_user_id,supervisor.full_name,COALESCE(supervisor.nickname,''),ra.student_user_id,u.full_name,ra.recorded_at,ra.source,ra.passed_at
	FROM rust_completion_achievements ra JOIN rust_completion_supervisors rs ON rs.student_user_id=ra.student_user_id
	JOIN users u ON u.id=ra.student_user_id JOIN users supervisor ON supervisor.id=rs.supervisor_user_id
	WHERE julianday(CASE WHEN ra.source='verified' AND julianday(ra.passed_at) IS NOT NULL THEN ra.passed_at ELSE ra.recorded_at END)>=julianday(?)
	  AND julianday(CASE WHEN ra.source='verified' AND julianday(ra.passed_at) IS NOT NULL THEN ra.passed_at ELSE ra.recorded_at END)<julianday(?)
	  AND (?=0 OR rs.supervisor_user_id=?)
	ORDER BY julianday(CASE WHEN ra.source='verified' AND julianday(ra.passed_at) IS NOT NULL THEN ra.passed_at ELSE ra.recorded_at END),u.full_name`, from, to, scope, scope)
	if err != nil {
		writeErr(w, 500, "could not load Rust achievements")
		return
	}
	for rows.Next() {
		var achievement Achievement
		if err = rows.Scan(&achievement.SupervisorID, &achievement.SupervisorName, &achievement.SupervisorNickname, &achievement.StudentID, &achievement.Name, &achievement.RecordedAt, &achievement.Source, &achievement.PassedAt); err != nil {
			break
		}
		achievements = append(achievements, achievement)
	}
	if err == nil {
		err = rows.Err()
	}
	rows.Close()
	if err != nil {
		writeErr(w, 500, "could not read Rust achievements")
		return
	}
	// A Rust completion is visible even for a late assignment whose target is
	// deferred. Preserve its original participant records for the Done card.
	completedAssignments := make(map[assignment]bool)
	for _, achievement := range achievements {
		completedAssignments[assignment{achievement.SupervisorID, achievement.StudentID}] = true
	}
	reportParticipants := participants[:0]
	for _, p := range participants {
		key := assignment{p.supervisorID, p.UserID}
		if !deferredAssignments[key] || completedAssignments[key] {
			reportParticipants = append(reportParticipants, p)
		}
	}
	writeJSON(w, 200, map[string]any{"away_ranges": ranges, "board_members": members, "tasks": evidence, "participants": reportParticipants, "journeys": journeys, "achievements": achievements, "eligibility_warning": piscineWarning})
}
