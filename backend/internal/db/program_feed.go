package db

import (
	"database/sql"
	"sort"
	"time"
)

const sqliteDateTimeLayout = "2006-01-02 15:04:05"

// ProgramMember is the minimal, SIS-safe representation of a Taskflow user.
// ID is used while assembling relationships and is never serialized.
type ProgramMember struct {
	ID            int64      `json:"-"`
	Login         string     `json:"login"`
	Active        bool       `json:"active"`
	AccountActive bool       `json:"account_active"`
	Roles         []string   `json:"roles"`
	Cohort        string     `json:"cohort"`
	Supervisors   []string   `json:"supervisors"`
	Supervisees   []string   `json:"supervisees"`
	ActiveBoards  int        `json:"active_boards"`
	AssignedAt    *time.Time `json:"assigned_at"`
}

// ListProgramMembers returns all non-admin-only users with a usable login.
// When hasLoginFilter is true, at most one canonical login match is returned.
func ListProgramMembers(conn *sql.DB, login string, hasLoginFilter bool) ([]ProgramMember, error) {
	filter := 0
	if hasLoginFilter {
		filter = 1
	}

	rows, err := conn.Query(`
		WITH active_board_counts AS (
			SELECT bm.user_id, COUNT(DISTINCT b.id) AS active_boards
			FROM board_members bm
			JOIN boards b ON b.id = bm.board_id
			WHERE b.status = 'active'
			GROUP BY bm.user_id
		), assignment_times AS (
			SELECT user_id, MIN(assigned_at) AS assigned_at
			FROM (
				SELECT supervisor_user_id AS user_id, assigned_at FROM supervisor_students
				UNION ALL
				SELECT student_user_id AS user_id, assigned_at FROM supervisor_students
			)
			GROUP BY user_id
		)
		SELECT
			u.id,
			LOWER(TRIM(u.nickname)),
			u.is_active,
			COALESCE(u.cohort, ''),
			CASE WHEN u.role = 'supervisor' OR EXISTS (
				SELECT 1 FROM user_roles ur WHERE ur.user_id = u.id AND ur.role = 'supervisor'
			) THEN 1 ELSE 0 END AS is_supervisor,
			CASE WHEN u.role = 'student' OR EXISTS (
				SELECT 1 FROM user_roles ur WHERE ur.user_id = u.id AND ur.role = 'student'
			) THEN 1 ELSE 0 END AS is_student,
			COALESCE(abc.active_boards, 0),
			COALESCE(at.assigned_at, ''),
			CASE WHEN u.is_active = 1 AND (
				EXISTS (
					SELECT 1 FROM supervisor_students ss
					WHERE ss.supervisor_user_id = u.id OR ss.student_user_id = u.id
				) OR COALESCE(abc.active_boards, 0) > 0
			) THEN 1 ELSE 0 END AS active
		FROM users u
		LEFT JOIN active_board_counts abc ON abc.user_id = u.id
		LEFT JOIN assignment_times at ON at.user_id = u.id
		WHERE TRIM(COALESCE(u.nickname, '')) <> ''
		  AND (
			u.role IN ('supervisor', 'student')
			OR EXISTS (
				SELECT 1 FROM user_roles ur
				WHERE ur.user_id = u.id AND ur.role IN ('supervisor', 'student')
			)
		  )
		  AND (? = 0 OR LOWER(TRIM(u.nickname)) = ?)
		ORDER BY LOWER(TRIM(u.nickname)), u.id
	`, filter, login)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	members := make([]ProgramMember, 0)
	byID := make(map[int64]int)
	byLogin := make(map[string]int)
	for rows.Next() {
		var member ProgramMember
		var accountActive, isSupervisor, isStudent, active int
		var assignedAt string
		if err := rows.Scan(
			&member.ID,
			&member.Login,
			&accountActive,
			&member.Cohort,
			&isSupervisor,
			&isStudent,
			&member.ActiveBoards,
			&assignedAt,
			&active,
		); err != nil {
			return nil, err
		}

		member.AccountActive = accountActive == 1
		member.Active = active == 1
		member.Roles = roles(isSupervisor == 1, isStudent == 1)
		member.Supervisors = make([]string, 0)
		member.Supervisees = make([]string, 0)
		member.AssignedAt = parseAssignedAt(assignedAt)

		// nickname is not unique, so users sharing a login merge into one member.
		if i, ok := byLogin[member.Login]; ok {
			mergeMember(&members[i], member)
			byID[member.ID] = i
			continue
		}
		members = append(members, member)
		byID[member.ID] = len(members) - 1
		byLogin[member.Login] = len(members) - 1
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	if len(members) == 0 {
		return members, nil
	}

	assignments, err := conn.Query(`
		SELECT
			ss.supervisor_user_id,
			ss.student_user_id,
			LOWER(TRIM(supervisor.nickname)),
			LOWER(TRIM(student.nickname)),
			supervisor.is_active
		FROM supervisor_students ss
		JOIN users supervisor ON supervisor.id = ss.supervisor_user_id
		JOIN users student ON student.id = ss.student_user_id
		WHERE TRIM(COALESCE(supervisor.nickname, '')) <> ''
		  AND TRIM(COALESCE(student.nickname, '')) <> ''
	`)
	if err != nil {
		return nil, err
	}
	defer assignments.Close()

	for assignments.Next() {
		var supervisorID, studentID int64
		var supervisorLogin, studentLogin string
		var supervisorActive int
		if err := assignments.Scan(&supervisorID, &studentID, &supervisorLogin, &studentLogin, &supervisorActive); err != nil {
			return nil, err
		}
		if supervisorIndex, ok := byID[supervisorID]; ok {
			members[supervisorIndex].Supervisees = append(members[supervisorIndex].Supervisees, studentLogin)
		}
		if studentIndex, ok := byID[studentID]; ok && supervisorActive == 1 {
			members[studentIndex].Supervisors = append(members[studentIndex].Supervisors, supervisorLogin)
		}
	}
	if err := assignments.Err(); err != nil {
		return nil, err
	}

	for i := range members {
		members[i].Supervisors = sortedUnique(members[i].Supervisors)
		members[i].Supervisees = sortedUnique(members[i].Supervisees)
	}
	return members, nil
}

// parseAssignedAt returns nil for a value it cannot read, so one bad row
// cannot take the whole feed down.
func parseAssignedAt(value string) *time.Time {
	if value == "" {
		return nil
	}
	for _, layout := range []string{sqliteDateTimeLayout, time.RFC3339} {
		if parsed, err := time.ParseInLocation(layout, value, time.UTC); err == nil {
			parsed = parsed.UTC()
			return &parsed
		}
	}
	return nil
}

func mergeMember(into *ProgramMember, other ProgramMember) {
	if other.Active && !into.Active && other.Cohort != "" {
		into.Cohort = other.Cohort
	} else if into.Cohort == "" {
		into.Cohort = other.Cohort
	}
	into.Active = into.Active || other.Active
	into.AccountActive = into.AccountActive || other.AccountActive
	into.Roles = roles(
		hasRole(into.Roles, "supervisor") || hasRole(other.Roles, "supervisor"),
		hasRole(into.Roles, "student") || hasRole(other.Roles, "student"),
	)
	into.ActiveBoards += other.ActiveBoards
	if other.AssignedAt != nil && (into.AssignedAt == nil || other.AssignedAt.Before(*into.AssignedAt)) {
		into.AssignedAt = other.AssignedAt
	}
}

func hasRole(roles []string, role string) bool {
	for _, r := range roles {
		if r == role {
			return true
		}
	}
	return false
}

func roles(isSupervisor, isStudent bool) []string {
	roles := make([]string, 0, 2)
	if isSupervisor {
		roles = append(roles, "supervisor")
	}
	if isStudent {
		roles = append(roles, "student")
	}
	return roles
}

func sortedUnique(values []string) []string {
	sort.Strings(values)
	unique := values[:0]
	for _, value := range values {
		if len(unique) == 0 || unique[len(unique)-1] != value {
			unique = append(unique, value)
		}
	}
	return unique
}
