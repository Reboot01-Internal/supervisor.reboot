package handlers

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"strconv"
	"strings"
	"time"

	"taskflow/internal/db"
	"taskflow/internal/models"
)

// Use retained award attribution, not today's supervisor assignments or active
// account status. Each supervisor/talent pair is unique in the achievement table.
const supervisorRustCompletionCredits = `FROM rust_completion_supervisors rs
 JOIN rust_completion_achievements ra ON ra.student_user_id = rs.student_user_id`

func (a *API) supervisorRustCompletionCount(supervisorID int64) (int64, error) {
	var count int64
	err := a.conn.QueryRow("SELECT COUNT(*) "+supervisorRustCompletionCredits+" WHERE rs.supervisor_user_id = ?", supervisorID).Scan(&count)
	return count, err
}

func (a *API) addSupervisorRustCompletionCounts(users []models.User) error {
	supervisors := make(map[int64]int)
	for i := range users {
		if users[i].Role == "supervisor" {
			supervisors[users[i].ID] = i
		}
	}
	if len(supervisors) == 0 {
		return nil
	}
	rows, err := a.conn.Query("SELECT rs.supervisor_user_id, COUNT(*) " + supervisorRustCompletionCredits + " GROUP BY rs.supervisor_user_id")
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var id, count int64
		if err := rows.Scan(&id, &count); err != nil {
			return err
		}
		if i, ok := supervisors[id]; ok {
			users[i].RustCompletionCount = count
		}
	}
	return rows.Err()
}

type rustAwardDetail struct {
	StudentID      int64  `json:"student_id"`
	FullName       string `json:"full_name"`
	Nickname       string `json:"nickname"`
	Source         string `json:"source"`
	CompletionDate string `json:"completion_date"`
	CanViewProfile bool   `json:"can_view_profile"`
}

// SupervisorRustAchievements provides the names behind the lifetime crown.
// Verify staff identity independently of the legacy role headers, and allow
// supervisors to read only their own earned awards, including past assignments.
func (a *API) SupervisorRustAchievements(w http.ResponseWriter, r *http.Request) {
	actor, role, ok := a.privateNoteViewer(w, r)
	if !ok {
		return
	}
	supervisorID, err := strconv.ParseInt(r.URL.Query().Get("supervisor_id"), 10, 64)
	if err != nil || supervisorID <= 0 {
		writeErr(w, http.StatusBadRequest, "Choose a supervisor")
		return
	}
	if role != "admin" && (role != "supervisor" || actor != supervisorID) {
		writeErr(w, http.StatusForbidden, "You may only view your own Rust achievements")
		return
	}
	isSupervisor, err := db.UserHasRole(a.conn, supervisorID, "supervisor")
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "Could not validate supervisor")
		return
	}
	if !isSupervisor {
		writeErr(w, http.StatusNotFound, "Supervisor not found")
		return
	}
	const completionDate = `CASE WHEN ra.source='verified' AND julianday(ra.passed_at) IS NOT NULL THEN ra.passed_at ELSE ra.recorded_at END`
	rows, err := a.conn.QueryContext(r.Context(), `SELECT ra.student_user_id, u.full_name, COALESCE(NULLIF(TRIM(u.nickname),''), substr(u.email,1,instr(u.email,'@')-1),''),
 ra.source, COALESCE(strftime('%Y-%m-%dT%H:%M:%fZ', `+completionDate+`),''),
 CASE WHEN ?='admin' OR (LOWER(TRIM(u.role))='student' AND EXISTS(
 SELECT 1 FROM supervisor_students ss WHERE ss.supervisor_user_id=? AND ss.student_user_id=u.id)) THEN 1 ELSE 0 END
 `+supervisorRustCompletionCredits+` JOIN users u ON u.id=ra.student_user_id
 WHERE rs.supervisor_user_id=?
 ORDER BY julianday(`+completionDate+`) DESC, u.full_name, u.id`, role, actor, supervisorID)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "Could not load Rust achievements")
		return
	}
	defer rows.Close()
	result := []rustAwardDetail{}
	for rows.Next() {
		var item rustAwardDetail
		if err := rows.Scan(&item.StudentID, &item.FullName, &item.Nickname, &item.Source, &item.CompletionDate, &item.CanViewProfile); err != nil {
			writeErr(w, http.StatusInternalServerError, "Could not read Rust achievements")
			return
		}
		result = append(result, item)
	}
	if err := rows.Err(); err != nil {
		writeErr(w, http.StatusInternalServerError, "Could not read Rust achievements")
		return
	}
	writeJSON(w, http.StatusOK, result)
}

// Record the first completion only, and keep its original supervisor credit
// even if the talent is reactivated or reassigned later.
func recordRustAchievement(tx *sql.Tx, studentID int64, source, passedAt string) error {
	res, err := tx.Exec(`INSERT INTO rust_completion_achievements(student_user_id,source,passed_at)
	VALUES(?,?,?) ON CONFLICT(student_user_id) DO NOTHING`, studentID, source, passedAt)
	if err != nil {
		return err
	}
	n, err := res.RowsAffected()
	if err != nil || n == 0 {
		return err
	}
	_, err = tx.Exec(`INSERT INTO rust_completion_supervisors(student_user_id,supervisor_user_id)
	SELECT student_user_id,supervisor_user_id FROM supervisor_students WHERE student_user_id=?`, studentID)
	return err
}

// Only an actual passing result for the module's final Rust project qualifies.
// Working, failed, undated or unrelated records cannot deactivate an account.
func rustPassDates(progress []piscineProgressRecord, now time.Time) map[string]time.Time {
	passes := map[string]time.Time{}
	for _, p := range progress {
		path := strings.TrimRight(p.Path, "/")
		if !strings.HasPrefix(path, "/bahrain/bh-module/") || !strings.HasSuffix(path, "/0-shell") ||
			strings.Contains(path, "/piscine-") || !p.Done || p.Grade == nil || *p.Grade < 1 {
			continue
		}
		passed, err := time.Parse(time.RFC3339Nano, p.UpdatedAt)
		if err != nil || passed.After(now) {
			continue
		}
		login := strings.ToLower(strings.TrimSpace(p.Login))
		if login == "" {
			continue
		}
		if prior := passes[login]; prior.IsZero() || passed.Before(prior) {
			passes[login] = passed
		}
	}
	return passes
}

func fetchRustPassDates(ctx context.Context, logins []string) (map[string]time.Time, error) {
	token, err := getRebootAdminToken()
	if err != nil {
		return nil, err
	}
	ctx, cancel := context.WithTimeout(ctx, 20*time.Second)
	defer cancel()
	// The final project may be a direct module child or nested under a track.
	payload, _ := json.Marshal(map[string]any{"query": `query RustCompletionDates($logins:[String!]!) {
	  progress(where:{userLogin:{_in:$logins},_or:[{path:{_eq:"/bahrain/bh-module/0-shell"}},{path:{_like:"/bahrain/bh-module/%/0-shell"}}],isDone:{_eq:true},grade:{_gte:1}}) {userLogin path grade isDone updatedAt}
	}`, "variables": map[string]any{"logins": logins}})
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, rebootSchoolURL()+"/api/graphql-engine/v1/graphql", bytes.NewReader(payload))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+token)
	req.Header.Set("Content-Type", "application/json")
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	var result struct {
		Data struct {
			Progress []piscineProgressRecord `json:"progress"`
		} `json:"data"`
		Errors []any `json:"errors"`
	}
	if res.StatusCode != http.StatusOK || json.NewDecoder(res.Body).Decode(&result) != nil || len(result.Errors) > 0 {
		return nil, fmt.Errorf("0-shell passing results unavailable")
	}
	return rustPassDates(result.Data.Progress, time.Now()), nil
}

// Verification is separate from deactivation. Previously inactive talents,
// manual achievements and explicit reactivations can all receive a verified
// historical completion without changing their current account status.
const rustVerificationEligible = `u.role='student'
 AND (EXISTS(SELECT 1 FROM supervisor_students ss WHERE ss.student_user_id=u.id)
      OR EXISTS(SELECT 1 FROM rust_completion_achievements ra WHERE ra.student_user_id=u.id))
 AND NOT EXISTS(SELECT 1 FROM user_roles ur WHERE ur.user_id=u.id AND ur.role IN ('admin','supervisor'))
 AND NOT EXISTS(SELECT 1 FROM rust_completion_achievements ra WHERE ra.student_user_id=u.id AND ra.source='verified' AND julianday(ra.passed_at) IS NOT NULL)`

func (a *API) applyRustPass(id int64, login string, passed time.Time) error {
	if passed.IsZero() || passed.After(time.Now()) {
		return nil
	}
	tx, err := a.conn.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var currentLogin, existingSource string
	var active, override bool
	err = tx.QueryRow(`SELECT u.nickname,u.is_active,
	COALESCE((SELECT ra.source FROM rust_completion_achievements ra WHERE ra.student_user_id=u.id),''),
	EXISTS(SELECT 1 FROM rust_completion_overrides ro WHERE ro.student_user_id=u.id)
	FROM users u WHERE u.id=? AND LOWER(u.nickname)=LOWER(?) AND `+rustVerificationEligible, id, login).Scan(&currentLogin, &active, &existingSource, &override)
	if err == sql.ErrNoRows {
		return nil
	}
	if err != nil {
		return err
	}
	if resolvedRole(currentLogin, "student") != "student" {
		return nil
	}
	passedAt := passed.UTC().Format(time.RFC3339Nano)
	if existingSource != "" {
		// Keep the original award and its supervisor snapshot; the verified
		// pass date supersedes an undated/manual recognition for report months.
		if _, err := tx.Exec(`UPDATE rust_completion_achievements SET source='verified',passed_at=? WHERE student_user_id=?`, passedAt, id); err != nil {
			return err
		}
	} else {
		if active && !override {
			if _, err := tx.Exec("UPDATE users SET is_active=0 WHERE id=?", id); err != nil {
				return err
			}
		}
		if err = recordRustAchievement(tx, id, "verified", passedAt); err != nil {
			return err
		}
	}
	return tx.Commit()
}

type rustCompletionSync struct {
	done chan struct{}
	err  error
}

// Manual Sync and the periodic worker share one scan instead of competing for
// the same upstream progress records and award transactions.
func (a *API) syncRustCompletions(ctx context.Context) error {
	a.rustSyncMu.Lock()
	if current := a.rustSync; current != nil {
		a.rustSyncMu.Unlock()
		select {
		case <-current.done:
			return current.err
		case <-ctx.Done():
			return ctx.Err()
		}
	}
	current := &rustCompletionSync{done: make(chan struct{})}
	a.rustSync = current
	a.rustSyncMu.Unlock()
	err := a.scanRustCompletions(ctx)
	a.rustSyncMu.Lock()
	current.err = err
	a.rustSync = nil
	close(current.done)
	a.rustSyncMu.Unlock()
	return err
}

func (a *API) scanRustCompletions(ctx context.Context) error {
	rows, err := a.conn.Query(`SELECT u.id,u.nickname FROM users u WHERE TRIM(u.nickname)<>'' AND ` + rustVerificationEligible)
	if err != nil {
		return err
	}
	type candidate struct {
		id    int64
		login string
	}
	candidates := []candidate{}
	for rows.Next() {
		var c candidate
		if err = rows.Scan(&c.id, &c.login); err != nil {
			rows.Close()
			return err
		}
		if resolvedRole(c.login, "student") == "student" {
			candidates = append(candidates, c)
		}
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return err
	}
	// Batch requests to keep the upstream query bounded.
	for i := 0; i < len(candidates); i += 100 {
		batch := candidates[i:min(i+100, len(candidates))]
		logins := make([]string, 0, len(batch))
		for _, c := range batch {
			logins = append(logins, c.login)
		}
		passes, err := fetchRustPassDates(ctx, logins)
		if err != nil {
			return err
		}
		for _, c := range batch {
			if passed := passes[strings.ToLower(strings.TrimSpace(c.login))]; !passed.IsZero() {
				if err := a.applyRustPass(c.id, c.login, passed); err != nil {
					return err
				}
			}
		}
	}
	return nil
}

func (a *API) StartRustCompletionWorker() {
	go func() {
		ticker := time.NewTicker(15 * time.Minute)
		defer ticker.Stop()
		for {
			if rebootSchoolURL() != "" {
				if err := a.syncRustCompletions(context.Background()); err != nil {
					log.Printf("Rust completion check unavailable: %v", err)
				}
			}
			<-ticker.C
		}
	}()
}
