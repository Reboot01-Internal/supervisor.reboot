package handlers

import (
	"database/sql"
	"errors"
	"net/http"
	"strconv"
	"strings"
	"taskflow/internal/utils"
	"time"
	"unicode/utf8"
)

var awayZone = time.FixedZone("Asia/Bahrain", 10800)
var (
	errAwayInvalid   = errors.New("choose valid dates and a reason")
	errAwayOverlap   = errors.New("this person already has an overlapping away period")
	errAwayNotFound  = errors.New("away period or person not found")
	errAwayForbidden = errors.New("you may only manage away periods you created for your currently assigned talents")
)

type awayRange struct {
	UserID int64  `json:"user_id"`
	Start  string `json:"start_date"`
	End    string `json:"end_date"`
}
type awayRecord struct {
	ID int64 `json:"id"`
	awayRange
	Name      string `json:"full_name"`
	Nickname  string `json:"nickname"`
	Role      string `json:"role"`
	Active    bool   `json:"is_active"`
	Reason    string `json:"reason"`
	Details   string `json:"details"`
	CanManage bool   `json:"can_manage"`
}
type awayInput struct {
	ID      int64  `json:"id"`
	UserID  int64  `json:"user_id"`
	Start   string `json:"start_date"`
	End     string `json:"end_date"`
	Reason  string `json:"reason"`
	Details string `json:"details"`
	Cancel  bool   `json:"cancel"`
}

func validAwayDate(value string) bool {
	t, err := time.ParseInLocation("2006-01-02", value, awayZone)
	return err == nil && t.Format("2006-01-02") == value && t.Year() >= 1900 && t.Year() <= 9999
}
func validAwayInput(in awayInput) bool {
	if in.ID < 0 || in.UserID <= 0 || !validAwayDate(in.Start) || !validAwayDate(in.End) || in.End < in.Start || utf8.RuneCountInString(in.Details) > 300 {
		return false
	}
	switch in.Reason {
	case "travel", "bereavement", "medical", "personal", "work_study":
		return true
	case "other":
		return strings.TrimSpace(in.Details) != ""
	}
	return false
}

// Match the profile's assignment boundary, and exclude accounts whose
// effective role is no longer a student. Use the transaction for mutations
// so assignment and ownership checks cannot be separated from the write.
func authorizeAwayStudent(q interface{ QueryRow(string, ...any) *sql.Row }, supervisorID, studentID int64) error {
	var login, role string
	err := q.QueryRow(`SELECT COALESCE(u.nickname,''), u.role FROM users u
		JOIN supervisor_students ss ON ss.student_user_id=u.id
		WHERE ss.supervisor_user_id=? AND u.id=? LIMIT 1`, supervisorID, studentID).Scan(&login, &role)
	if err == sql.ErrNoRows {
		return errAwayForbidden
	}
	if err != nil {
		return err
	}
	if resolvedRole(login, role) != "student" {
		return errAwayForbidden
	}
	return nil
}

func authorizeAwayMutation(tx *sql.Tx, actor int64, viewerRole string, in awayInput) error {
	if viewerRole == "admin" {
		return nil
	}
	if viewerRole != "supervisor" {
		return errAwayForbidden
	}
	target := in.UserID
	if in.ID > 0 {
		// Look up the actual target/creator, never trust an ID supplied in
		// the JSON body when editing or cancelling an existing period.
		var owner sql.NullInt64
		err := tx.QueryRow(`SELECT user_id,created_by FROM user_away_periods WHERE id=? AND cancelled_at=''`, in.ID).Scan(&target, &owner)
		if err == sql.ErrNoRows {
			return errAwayForbidden
		}
		if err != nil {
			return err
		}
		if !owner.Valid || owner.Int64 != actor || (!in.Cancel && target != in.UserID) {
			return errAwayForbidden
		}
	}
	return authorizeAwayStudent(tx, actor, target)
}

func (a *API) saveAwayPeriod(actor int64, viewerRole string, in awayInput) error {
	tx, err := a.conn.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err = authorizeAwayMutation(tx, actor, viewerRole, in); err != nil {
		return err
	}
	if in.Cancel {
		if in.ID <= 0 {
			return errAwayInvalid
		}
		res, err := tx.Exec(`UPDATE user_away_periods SET cancelled_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),cancelled_by=? WHERE id=? AND cancelled_at=''`, actor, in.ID)
		if err != nil {
			return err
		}
		n, err := res.RowsAffected()
		if err != nil {
			return err
		}
		if n == 0 {
			return errAwayNotFound
		}
		return tx.Commit()
	}
	in.Details = strings.TrimSpace(in.Details)
	if !validAwayInput(in) {
		return errAwayInvalid
	}
	// Never change account status or create a Rust achievement. Editing a past
	// schedule for somebody who has since left is also allowed.
	var login, role string
	var active bool
	err = tx.QueryRow(`SELECT COALESCE(nickname,''),role,is_active FROM users WHERE id=?`, in.UserID).Scan(&login, &role, &active)
	if err == sql.ErrNoRows {
		return errAwayNotFound
	}
	if err != nil {
		return err
	}
	if resolvedRole(login, role) != "student" && resolvedRole(login, role) != "supervisor" {
		return errAwayInvalid
	}
	if !active && in.ID == 0 && in.End >= time.Now().In(awayZone).Format("2006-01-02") {
		return errAwayInvalid
	}
	var overlap bool
	if err = tx.QueryRow(`SELECT EXISTS(SELECT 1 FROM user_away_periods WHERE user_id=? AND id<>? AND cancelled_at='' AND start_date<=? AND end_date>=?)`, in.UserID, in.ID, in.End, in.Start).Scan(&overlap); err != nil {
		return err
	}
	if overlap {
		return errAwayOverlap
	}
	if in.ID > 0 {
		res, err := tx.Exec(`UPDATE user_away_periods SET start_date=?,end_date=?,reason=?,details=?,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND user_id=? AND cancelled_at=''`, in.Start, in.End, in.Reason, in.Details, in.ID, in.UserID)
		if err != nil {
			return err
		}
		n, err := res.RowsAffected()
		if err != nil {
			return err
		}
		if n == 0 {
			return errAwayNotFound
		}
	} else {
		if _, err = tx.Exec(`INSERT INTO user_away_periods(user_id,start_date,end_date,reason,details,created_by) VALUES(?,?,?,?,?,?)`, in.UserID, in.Start, in.End, in.Reason, in.Details, actor); err != nil {
			return err
		}
	}
	return tx.Commit()
}

// Administrators manage all leave. Supervisors may create leave for their
// assigned students and edit/cancel periods they created. Other periods are
// read-only, with private reasons and notes withheld.
func (a *API) AwayPeriods(w http.ResponseWriter, r *http.Request) {
	actor, role, ok := a.privateNoteViewer(w, r)
	if !ok {
		return
	}
	if role != "admin" && role != "supervisor" {
		writeErr(w, 403, "Staff access required")
		return
	}
	if r.Method == http.MethodPost {
		var in awayInput
		if utils.ReadJSON(r, &in) != nil {
			writeErr(w, 400, "Invalid away period")
			return
		}
		err := a.saveAwayPeriod(actor, role, in)
		switch {
		case err == nil:
			writeJSON(w, 200, map[string]bool{"ok": true})
		case errors.Is(err, errAwayForbidden):
			writeErr(w, 403, err.Error())
		case errors.Is(err, errAwayInvalid):
			writeErr(w, 400, "Choose valid dates, an eligible account and a reason (describe Other).")
		case errors.Is(err, errAwayOverlap):
			writeErr(w, 409, err.Error())
		case errors.Is(err, errAwayNotFound):
			writeErr(w, 404, err.Error())
		default:
			writeErr(w, 500, "Could not save away period")
		}
		return
	}
	var userID int64
	from, until := "", ""
	if raw := r.URL.Query().Get("user_id"); raw != "" {
		var err error
		userID, err = strconv.ParseInt(raw, 10, 64)
		if err != nil || userID <= 0 {
			writeErr(w, 400, "Choose a person")
			return
		}
	}
	if month := r.URL.Query().Get("month"); month != "" {
		start, err := time.ParseInLocation("2006-01", month, awayZone)
		if err != nil || start.Format("2006-01") != month {
			writeErr(w, 400, "Choose a valid month")
			return
		}
		from = start.Format("2006-01-02")
		until = start.AddDate(0, 1, -1).Format("2006-01-02")
	}
	if userID == 0 && from == "" {
		writeErr(w, 400, "Choose a month or person")
		return
	}
	if role == "supervisor" && userID > 0 {
		if err := authorizeAwayStudent(a.conn, actor, userID); err != nil {
			if errors.Is(err, errAwayForbidden) {
				writeErr(w, 403, "You may only view your assigned talents' away periods")
			} else {
				writeErr(w, 500, "Could not validate assignment")
			}
			return
		}
	}
	rows, err := a.conn.Query(`SELECT p.id,p.user_id,p.start_date,p.end_date,u.full_name,COALESCE(u.nickname,''),u.role,u.is_active,
	CASE WHEN ?='admin' OR (p.created_by=? AND ?<>0) THEN p.reason ELSE 'private' END,
	CASE WHEN ?='admin' OR (p.created_by=? AND ?<>0) THEN p.details ELSE '' END,
	CASE WHEN ?='admin' OR p.created_by=? THEN 1 ELSE 0 END
	FROM user_away_periods p JOIN users u ON u.id=p.user_id
	WHERE p.cancelled_at='' AND (?=0 OR p.user_id=?) AND (?='' OR (p.end_date>=? AND p.start_date<=?))
	AND (?='admin' OR (LOWER(TRIM(u.role))='student' AND EXISTS(
	 SELECT 1 FROM supervisor_students ss WHERE ss.supervisor_user_id=? AND ss.student_user_id=p.user_id)))
	ORDER BY p.start_date,u.full_name,p.id`, role, actor, userID, role, actor, userID, role, actor, userID, userID, from, from, until, role, actor)
	if err != nil {
		writeErr(w, 500, "Could not load away periods")
		return
	}
	defer rows.Close()
	result := []awayRecord{}
	for rows.Next() {
		var item awayRecord
		if err = rows.Scan(&item.ID, &item.UserID, &item.Start, &item.End, &item.Name, &item.Nickname, &item.Role, &item.Active, &item.Reason, &item.Details, &item.CanManage); err != nil {
			break
		}
		if role == "supervisor" && resolvedRole(item.Nickname, item.Role) != "student" {
			continue
		}
		result = append(result, item)
	}
	if err == nil {
		err = rows.Err()
	}
	if err != nil {
		writeErr(w, 500, "Could not read away periods")
		return
	}
	writeJSON(w, 200, result)
}

// Reports get date evidence only, never private reasons or descriptions.
func (a *API) monthlyAwayRanges(start, end time.Time, scope int64) ([]awayRange, error) {
	rows, err := a.conn.Query(`SELECT p.user_id,p.start_date,p.end_date FROM user_away_periods p
	WHERE p.cancelled_at='' AND p.start_date<=? AND p.end_date>=?
	AND (?=0 OR p.user_id=? OR EXISTS(SELECT 1 FROM supervisor_students s WHERE s.supervisor_user_id=? AND s.student_user_id=p.user_id)
	OR EXISTS(SELECT 1 FROM board_members bm JOIN boards b ON b.id=bm.board_id JOIN supervisor_files sf ON sf.id=b.supervisor_file_id WHERE sf.supervisor_user_id=? AND bm.user_id=p.user_id))`, end.AddDate(0, 0, -1).In(awayZone).Format("2006-01-02"), start.In(awayZone).Format("2006-01-02"), scope, scope, scope, scope)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	ranges := []awayRange{}
	for rows.Next() {
		var r awayRange
		if err = rows.Scan(&r.UserID, &r.Start, &r.End); err != nil {
			return nil, err
		}
		ranges = append(ranges, r)
	}
	return ranges, rows.Err()
}

func awayDay(date string, ranges []awayRange, ids ...int64) bool {
	for _, r := range ranges {
		if date < r.Start || date > r.End {
			continue
		}
		for _, id := range ids {
			if id == r.UserID {
				return true
			}
		}
	}
	return false
}

// Exclude the union of supervisor and talent away days from the eligible
// period; each full week away reduces one meeting, with fewer than seven
// available days still requiring one meeting; a fully away period waives it.
func awayMeetingTarget(base int, eligibleFrom string, end time.Time, ranges []awayRange, supervisorID, talentID int64) (target, awayDays, available int) {
	target = base
	eligible, ok := reportTimestamp(eligibleFrom)
	if !ok || base <= 0 {
		return
	}
	d := eligible.In(awayZone)
	d = time.Date(d.Year(), d.Month(), d.Day(), 0, 0, 0, 0, awayZone)
	for ; d.Before(end); d = d.AddDate(0, 0, 1) {
		if awayDay(d.Format("2006-01-02"), ranges, supervisorID, talentID) {
			awayDays++
		} else {
			available++
		}
	}
	if awayDays > 0 {
		target = max(1, base-awayDays/7)
		if available == 0 {
			target = 0
		}
	}
	return
}
