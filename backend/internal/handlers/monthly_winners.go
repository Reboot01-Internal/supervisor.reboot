package handlers

import (
	"bytes"
	"database/sql"
	"errors"
	"image"
	_ "image/jpeg"
	_ "image/png"
	"io"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"
)

func winnerMonth(w http.ResponseWriter, r *http.Request) (string, bool) {
	month := r.URL.Query().Get("month")
	date, err := time.Parse("2006-01", month)
	if err != nil || date.Format("2006-01") != month || month < "2026-12" {
		writeErr(w, http.StatusBadRequest, "Choose December 2026 or a later month")
		return "", false
	}
	return month, true
}

func (a *API) MonthlyWinner(w http.ResponseWriter, r *http.Request) {
	month, ok := winnerMonth(w, r)
	if !ok {
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	var name, story string
	var hasPortrait bool
	err := a.conn.QueryRowContext(r.Context(), "SELECT name, story, length(portrait) > 0 FROM monthly_winners WHERE month = ?", month).Scan(&name, &story, &hasPortrait)
	if errors.Is(err, sql.ErrNoRows) {
		writeJSON(w, http.StatusOK, nil)
		return
	}
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "Could not load the monthly winner")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"name": name, "story": story, "has_portrait": hasPortrait})
}

func (a *API) MonthlyWinnerPortrait(w http.ResponseWriter, r *http.Request) {
	month, ok := winnerMonth(w, r)
	if !ok {
		return
	}
	var portrait []byte
	var contentType string
	err := a.conn.QueryRowContext(r.Context(), "SELECT portrait, portrait_type FROM monthly_winners WHERE month = ? AND length(portrait) > 0", month).Scan(&portrait, &contentType)
	if errors.Is(err, sql.ErrNoRows) {
		http.NotFound(w, r)
		return
	}
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "Could not load the winner photo")
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Content-Type", contentType)
	_, _ = w.Write(portrait)
}

func (a *API) SaveMonthlyWinner(w http.ResponseWriter, r *http.Request) {
	_, role, ok := a.privateNoteViewer(w, r)
	if !ok {
		return
	}
	if role != "admin" {
		writeErr(w, http.StatusForbidden, "Admin access required")
		return
	}
	month, ok := winnerMonth(w, r)
	if !ok {
		return
	}
	const maxPhotoBytes = 5 << 20
	r.Body = http.MaxBytesReader(w, r.Body, maxPhotoBytes+32768)
	if err := r.ParseMultipartForm(maxPhotoBytes); err != nil {
		writeErr(w, http.StatusBadRequest, "Choose a photo smaller than 5 MB")
		return
	}
	defer r.MultipartForm.RemoveAll()
	name := strings.TrimSpace(r.FormValue("name"))
	story := strings.TrimSpace(r.FormValue("story"))
	if name == "" && story == "" {
		if _, err := a.conn.ExecContext(r.Context(), "DELETE FROM monthly_winners WHERE month = ?", month); err != nil {
			writeErr(w, http.StatusInternalServerError, "Could not clear the monthly winner")
			return
		}
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if name == "" || story == "" || utf8.RuneCountInString(name) > 120 || utf8.RuneCountInString(story) > 2000 {
		writeErr(w, http.StatusBadRequest, "Enter a name (up to 120 characters) and a reason (up to 2,000 characters)")
		return
	}
	file, _, err := r.FormFile("portrait")
	if errors.Is(err, http.ErrMissingFile) {
		removePortrait := r.FormValue("remove_portrait") == "true"
		_, err = a.conn.ExecContext(r.Context(), `
			INSERT INTO monthly_winners(month, name, story, portrait, portrait_type) VALUES (?, ?, ?, X'', '')
			ON CONFLICT(month) DO UPDATE SET name=excluded.name, story=excluded.story,
				portrait=CASE WHEN ? THEN X'' ELSE monthly_winners.portrait END,
				portrait_type=CASE WHEN ? THEN '' ELSE monthly_winners.portrait_type END
		`, month, name, story, removePortrait, removePortrait)
		if err != nil {
			writeErr(w, http.StatusInternalServerError, "Could not save the monthly winner")
			return
		}
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if err != nil {
		writeErr(w, http.StatusBadRequest, "Could not read the winner photo")
		return
	}
	defer file.Close()
	portrait, err := io.ReadAll(io.LimitReader(file, maxPhotoBytes+1))
	if err != nil || len(portrait) > maxPhotoBytes {
		writeErr(w, http.StatusBadRequest, "Choose a photo smaller than 5 MB")
		return
	}
	config, format, err := image.DecodeConfig(bytes.NewReader(portrait))
	if err != nil || config.Width > 6000 || config.Height > 6000 || (format != "jpeg" && format != "png") {
		writeErr(w, http.StatusBadRequest, "Choose a JPEG or PNG photo up to 6,000 pixels on each side")
		return
	}
	_, err = a.conn.ExecContext(r.Context(), `
		INSERT INTO monthly_winners(month, name, story, portrait, portrait_type) VALUES (?, ?, ?, ?, ?)
		ON CONFLICT(month) DO UPDATE SET name=excluded.name, story=excluded.story,
			portrait=excluded.portrait, portrait_type=excluded.portrait_type
	`, month, name, story, portrait, "image/"+format)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "Could not save the monthly winner")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
