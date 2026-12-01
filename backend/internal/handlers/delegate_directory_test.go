package handlers

import (
	"context"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestDirectoryDelegateAuthorizationUsesSession(t *testing.T) {
	a := &API{}
	request := func(login string) *httptest.ResponseRecorder {
		req := httptest.NewRequest("POST", "/api/delegate/directory", strings.NewReader(`{}`))
		ctx := context.WithValue(req.Context(), authContextKey{}, authenticatedUser{ID: 1, Login: login, Role: "student"})
		req = req.WithContext(ctx)
		w := httptest.NewRecorder()
		a.DelegateDirectory(w, req)
		return w
	}

	if w := request("someone-else"); w.Code != 403 {
		t.Fatalf("non-delegate status %d: %s", w.Code, w.Body.String())
	}
	if w := request("falmoath"); w.Code != 400 {
		t.Fatalf("delegate did not pass session authorization: %d %s", w.Code, w.Body.String())
	}
}
