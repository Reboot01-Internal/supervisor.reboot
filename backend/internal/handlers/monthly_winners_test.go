package handlers

import (
	"bytes"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"image"
	"image/png"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
)

func TestMonthlyWinnerPublishAndUpdate(t *testing.T) {
	school := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var query struct{ Variables map[string]string }
		if json.NewDecoder(r.Body).Decode(&query) != nil {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		login := query.Variables["login"]
		_ = json.NewEncoder(w).Encode(map[string]any{"data": map[string]any{"user": []map[string]string{
			{"login": login, "email": login + "@example.test"},
		}}})
	}))
	defer school.Close()
	t.Setenv("SCHOOL_URL", school.URL)
	conn, err := sql.Open("sqlite3", ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	schema, err := os.ReadFile("../../migrations/028_monthly_winners.sql")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := conn.Exec(string(schema) + `
		CREATE TABLE users(id INTEGER, email TEXT, role TEXT, is_active INTEGER);
		INSERT INTO users VALUES (1,'editor@example.test','admin',1),
			(2,'viewer@example.test','supervisor',1);`); err != nil {
		t.Fatal(err)
	}
	api := &API{conn: conn}
	var photo bytes.Buffer
	if err := png.Encode(&photo, image.NewRGBA(image.Rect(0, 0, 2, 3))); err != nil {
		t.Fatal(err)
	}
	const path = "/monthly-winner?month=2026-12"
	save := func(login, story string, upload, remove bool, status int) {
		t.Helper()
		var form bytes.Buffer
		writer := multipart.NewWriter(&form)
		name := "Example Winner"
		if story == "" {
			name = ""
		}
		_ = writer.WriteField("name", name)
		_ = writer.WriteField("story", story)
		if remove {
			_ = writer.WriteField("remove_portrait", "true")
		}
		if upload {
			file, err := writer.CreateFormFile("portrait", "winner.png")
			if err != nil {
				t.Fatal(err)
			}
			_, _ = file.Write(photo.Bytes())
		}
		_ = writer.Close()
		req := httptest.NewRequest(http.MethodPost, "/admin"+path, &form)
		req.Header.Set("Content-Type", writer.FormDataContentType())
		payload, _ := json.Marshal(map[string]string{"sub": login})
		req.Header.Set("Authorization", "Bearer header."+base64.RawURLEncoding.EncodeToString(payload)+".signature")
		w := httptest.NewRecorder()
		api.SaveMonthlyWinner(w, req)
		if w.Code != status {
			t.Fatalf("save as %s returned %d: %s", login, w.Code, w.Body.String())
		}
	}
	save("viewer", "Not allowed", true, false, 403)
	save("editor", "First reason", false, false, 204)
	save("editor", "First reason", true, false, 204)
	save("editor", "Updated reason", false, false, 204)

	record := httptest.NewRecorder()
	api.MonthlyWinner(record, httptest.NewRequest(http.MethodGet, path, nil))
	if record.Code != 200 || !strings.Contains(record.Body.String(), "Updated reason") {
		t.Fatalf("unexpected public winner response: %s", record.Body.String())
	}
	portrait := httptest.NewRecorder()
	api.MonthlyWinnerPortrait(portrait, httptest.NewRequest(http.MethodGet, "/monthly-winner/portrait?month=2026-12", nil))
	if portrait.Code != 200 || portrait.Header().Get("Content-Type") != "image/png" || !bytes.Equal(portrait.Body.Bytes(), photo.Bytes()) {
		t.Fatal("updating text did not preserve the published photo")
	}
	save("editor", "Still published", false, true, 204)
	record = httptest.NewRecorder()
	api.MonthlyWinner(record, httptest.NewRequest(http.MethodGet, path, nil))
	if !strings.Contains(record.Body.String(), `"has_portrait":false`) || !strings.Contains(record.Body.String(), "Still published") {
		t.Fatalf("removing the photo changed the winner entry: %s", record.Body.String())
	}
	portrait = httptest.NewRecorder()
	api.MonthlyWinnerPortrait(portrait, httptest.NewRequest(http.MethodGet, "/monthly-winner/portrait?month=2026-12", nil))
	if portrait.Code != 404 {
		t.Fatal("removed photo is still available")
	}

	save("editor", "", false, false, 204)
	record = httptest.NewRecorder()
	api.MonthlyWinner(record, httptest.NewRequest(http.MethodGet, path, nil))
	if record.Code != 200 || strings.TrimSpace(record.Body.String()) != "null" {
		t.Fatal("cleared month still has a published winner")
	}

}
