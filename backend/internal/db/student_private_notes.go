package db

import (
	"database/sql"
	"strings"

	"taskflow/internal/models"
)

func CreateStudentPrivateNote(conn *sql.DB, studentID, authorUserID int64, body, category string) (int64, error) {
	body = strings.TrimSpace(body)
	res, err := conn.Exec(`
		INSERT INTO student_private_notes (student_user_id, author_user_id, body, category)
		VALUES (?, ?, ?, ?)
	`, studentID, authorUserID, body, category)
	if err != nil {
		return 0, err
	}
	return res.LastInsertId()
}

func ListStudentPrivateNotes(conn *sql.DB, studentID int64, category, resolution, from, until string, limit, offset int) ([]models.StudentPrivateNote, error) {
	if limit <= 0 {
		limit = 100
	}

	rows, err := conn.Query(`
		SELECT
			n.id,
			n.student_user_id,
			n.author_user_id,
			COALESCE(u.full_name, 'Unknown'),
 COALESCE(NULLIF(TRIM(u.nickname), ''), CASE WHEN INSTR(u.email, '@') > 0 THEN SUBSTR(u.email, 1, INSTR(u.email, '@') - 1) ELSE '' END),
			LOWER(TRIM(COALESCE(u.role, ''))),
			n.body,
			n.created_at,
			n.updated_at,
			n.category, n.resolved_at, s.full_name
		FROM student_private_notes n
		JOIN users s ON s.id = n.student_user_id
		LEFT JOIN users u ON u.id = n.author_user_id
		WHERE (? = 0 OR n.student_user_id = ?)
		  AND (? = '' OR n.category = ?)
		  AND (? = '' OR (datetime(n.created_at) >= ? AND datetime(n.created_at) < ?))
		  AND (? = '' OR (? = 'open' AND n.resolved_at = '') OR (? = 'resolved' AND n.resolved_at <> ''))
		ORDER BY n.created_at DESC, n.id DESC
		LIMIT ? OFFSET ?
	`, studentID, studentID, category, category, from, from, until, resolution, resolution, resolution, limit, offset)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := []models.StudentPrivateNote{}
	for rows.Next() {
		var note models.StudentPrivateNote
		if err := rows.Scan(
			&note.ID,
			&note.StudentID,
			&note.AuthorUserID,
			&note.AuthorName,
			&note.AuthorUsername,
			&note.AuthorRole,
			&note.Body,
			&note.CreatedAt,
			&note.UpdatedAt,
			&note.Category, &note.ResolvedAt, &note.StudentName,
		); err != nil {
			return nil, err
		}
		out = append(out, note)
	}
	return out, rows.Err()
}

// EnsurePrivateNoteCategories upgrades existing notes as normal notes.
func EnsurePrivateNoteCategories(conn *sql.DB) error {
	tx, err := conn.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	for _, column := range []struct{ name, statement string }{
		{"category", "ALTER TABLE student_private_notes ADD COLUMN category TEXT NOT NULL DEFAULT 'normal'"},
		{"resolved_at", "ALTER TABLE student_private_notes ADD COLUMN resolved_at TEXT NOT NULL DEFAULT ''"},
	} {
		var exists bool
		if err := tx.QueryRow("SELECT EXISTS(SELECT 1 FROM pragma_table_info('student_private_notes') WHERE name = ?)", column.name).Scan(&exists); err != nil {
			return err
		}
		if !exists {
			if _, err := tx.Exec(column.statement); err != nil {
				return err
			}
		}
	}
	return tx.Commit()
}
