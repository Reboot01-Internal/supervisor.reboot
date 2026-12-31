package handlers

import (
	"bytes"
	"database/sql"
	"errors"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"

	_ "github.com/mattn/go-sqlite3"
)

func TestStipendIBANs(t *testing.T) {
	ctx := t.Context()
	db, err := sql.Open("sqlite3", ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	db.SetMaxOpenConns(1)
	migration, err := os.ReadFile("../../migrations/032_supervisor_ibans.sql")
	if err != nil {
		t.Fatal(err)
	}
	_, err = db.Exec(`CREATE TABLE users(id INTEGER PRIMARY KEY,is_active INTEGER,role TEXT);
 CREATE TABLE user_roles(user_id INTEGER,role TEXT);
 CREATE TABLE supervisor_files(supervisor_user_id INTEGER);
 INSERT INTO users VALUES(1,1,'supervisor'),(2,0,'supervisor'),(3,1,'admin');
 INSERT INTO user_roles VALUES(3,'supervisor');
 INSERT INTO supervisor_files VALUES(1),(2),(3);` + string(migration) + string(migration))
	if err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(t.TempDir(), "test.iban-key")
	box, err := stipendCipher(path, true)
	if err != nil {
		t.Fatal(err)
	}
	const example = "BH00TEST00000000000000"
	if err = saveIBANs(ctx, db, box, []stipendIBAN{{1, example, 0}}); err != nil {
		t.Fatal(err)
	}
	var data []byte
	if err = db.QueryRow("SELECT ciphertext FROM supervisor_ibans").Scan(&data); err != nil || bytes.Contains(data, []byte(example)) {
		t.Fatal("plaintext or missing IBAN")
	}
	box, err = stipendCipher(path, false)
	if err != nil {
		t.Fatal(err)
	}
	for _, id := range []int64{1, 2, 99} {
		err = saveIBANs(ctx, db, box, []stipendIBAN{{3, example, 0}, {id, example, 0}})
		if !errors.Is(err, errStaleIBAN) {
			t.Fatal("expected rejected batch", err)
		}
	}
	rows, err := readIBANs(ctx, db, box)
	if err != nil || len(rows) != 1 || rows[0] != (stipendIBAN{1, example, 1}) {
		t.Fatal("roundtrip or rollback failed", err)
	}
	if err = saveIBANs(ctx, db, box, []stipendIBAN{{1, "", 1}, {3, example, 0}}); err != nil {
		t.Fatal(err)
	}
	if err = saveIBANs(ctx, db, box, []stipendIBAN{{1, example, 1}}); !errors.Is(err, errStaleIBAN) {
		t.Fatal("stale edit accepted")
	}
	if _, err = stipendCipher(path+".missing", false); err == nil {
		t.Fatal("missing key silently replaced")
	}
}
func TestStipendIBANsRequireLogin(t *testing.T) {
	for _, method := range []string{"GET", "POST"} {
		w := httptest.NewRecorder()
		r := httptest.NewRequest(method, "/", nil)
		r.Header.Set("X-User-Role", "admin")
		(&API{}).AdminStipendIBANs(w, r)
		if w.Code != 403 || w.Header().Get("Cache-Control") != "no-store" {
			t.Fatal(w.Code)
		}
	}
}
