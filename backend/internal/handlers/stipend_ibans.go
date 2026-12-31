package handlers

import (
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"os"
	"regexp"
	"strconv"
	"strings"
)

type stipendIBAN struct {
	ID       int64  `json:"id"`
	IBAN     string `json:"iban"`
	Revision int64  `json:"revision"`
}

var bahrainIBAN = regexp.MustCompile(`^BH[0-9]{2}[A-Z]{4}[A-Z0-9]{14}$`)
var errStaleIBAN = errors.New("supervisor or IBAN changed")

// Keep the key outside SQLite. Never replace a missing key for existing records.
func stipendCipher(path string, allowCreate bool) (cipher.AEAD, error) {
	key, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) && allowCreate {
		key = make([]byte, 32)
		if _, err = rand.Read(key); err != nil {
			return nil, err
		}
		f, e := os.OpenFile(path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
		if e != nil {
			return nil, e
		}
		_, err = f.Write(key)
		if e = f.Close(); e != nil {
			return nil, e
		}
	}
	if err != nil {
		return nil, err
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	return cipher.NewGCMWithRandomNonce(block)
}

const stipendUsers = `SELECT u.id FROM users u JOIN supervisor_files sf ON sf.supervisor_user_id=u.id
 WHERE u.is_active=1 AND (u.role='supervisor' OR EXISTS
 (SELECT 1 FROM user_roles ur WHERE ur.user_id=u.id AND ur.role='supervisor'))`

func readIBANs(ctx context.Context, db *sql.DB, box cipher.AEAD) ([]stipendIBAN, error) {
	rows, err := db.QueryContext(ctx, `SELECT supervisor_user_id,ciphertext,revision FROM supervisor_ibans WHERE supervisor_user_id IN (`+stipendUsers+`)`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	result := []stipendIBAN{}
	for rows.Next() {
		var item stipendIBAN
		var data []byte
		if err = rows.Scan(&item.ID, &data, &item.Revision); err != nil {
			return nil, err
		}
		plain, e := box.Open(nil, nil, data, []byte(strconv.FormatInt(item.ID, 10)))
		if e != nil {
			return nil, e
		}
		item.IBAN = string(plain)
		result = append(result, item)
	}
	return result, rows.Err()
}

func saveIBANs(ctx context.Context, db *sql.DB, box cipher.AEAD, changes []stipendIBAN) error {
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	for _, item := range changes {
		data := box.Seal(nil, nil, []byte(item.IBAN), []byte(strconv.FormatInt(item.ID, 10)))
		// A cleared value retains its revision so stale browser copies stay cleared.
		var res sql.Result
		if item.Revision == 0 {
			res, err = tx.ExecContext(ctx, `INSERT INTO supervisor_ibans(supervisor_user_id,ciphertext)
    SELECT ?,? WHERE ? IN (`+stipendUsers+`) ON CONFLICT(supervisor_user_id) DO NOTHING`, item.ID, data, item.ID)
		} else {
			res, err = tx.ExecContext(ctx, `UPDATE supervisor_ibans SET ciphertext=?,revision=revision+1
    WHERE supervisor_user_id=? AND revision=? AND supervisor_user_id IN (`+stipendUsers+`)`, data, item.ID, item.Revision)
		}
		if err != nil {
			return err
		}
		n, e := res.RowsAffected()
		if e != nil {
			return e
		}
		if n != 1 {
			return errStaleIBAN
		}
	}
	return tx.Commit()
}

func (a *API) AdminStipendIBANs(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if !a.verifiedAttendanceAdmin(w, r) {
		return
	}
	var changes []stipendIBAN
	if r.Method == http.MethodPost {
		if json.NewDecoder(http.MaxBytesReader(w, r.Body, 65536)).Decode(&changes) != nil || len(changes) == 0 {
			writeErr(w, 400, "No valid changes supplied")
			return
		}
		seen := map[int64]bool{}
		for i, item := range changes {
			iban := strings.ToUpper(strings.Join(strings.Fields(item.IBAN), ""))
			if item.ID <= 0 || item.Revision < 0 || seen[item.ID] || (iban != "" && !bahrainIBAN.MatchString(iban)) {
				writeErr(w, 400, "Check the supervisor and Bahrain IBAN format")
				return
			}
			seen[item.ID] = true
			changes[i].IBAN = iban
		}
	}
	ctx := r.Context()
	fail := func() { writeErr(w, 500, "IBAN storage unavailable. Contact the administrator.") }
	var exists bool
	if a.conn.QueryRowContext(ctx, "SELECT EXISTS(SELECT 1 FROM supervisor_ibans)").Scan(&exists) != nil {
		fail()
		return
	}
	path := os.Getenv("STIPEND_KEY_FILE")
	if path == "" {
		path = os.Getenv("DB_PATH")
		if path == "" {
			path = "./data/app.db"
		}
		path += ".iban-key"
	}
	box, err := stipendCipher(path, !exists)
	if err != nil {
		fail()
		return
	}
	if r.Method == http.MethodPost {
		err = saveIBANs(ctx, a.conn, box, changes)
		if errors.Is(err, errStaleIBAN) {
			writeErr(w, 409, "Supervisor details changed. Reopen the report and review the latest IBANs.")
			return
		}
		if err != nil {
			fail()
			return
		}
		writeJSON(w, 200, true)
		return
	}
	result, err := readIBANs(ctx, a.conn, box)
	if err != nil {
		fail()
		return
	}
	writeJSON(w, 200, result)
}
