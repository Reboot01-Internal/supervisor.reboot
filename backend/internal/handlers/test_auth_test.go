package handlers

import (
	"context"
	"net/http"
)

func authenticatedTestRequest(r *http.Request, id int64, role, login, email string) *http.Request {
	user := authenticatedUser{ID: id, FullName: login, Email: email, Login: login, Role: role}
	return r.WithContext(context.WithValue(r.Context(), authContextKey{}, user))
}

func authenticatedTestRequestWithName(r *http.Request, id int64, role, login, email, fullName string) *http.Request {
	user := authenticatedUser{ID: id, FullName: fullName, Email: email, Login: login, Role: role}
	return r.WithContext(context.WithValue(r.Context(), authContextKey{}, user))
}
