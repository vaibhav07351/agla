package app

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/vaibhav/agla-server/internal/platform/config"
)

type fakeDB struct{ err error }

func (f fakeDB) Ping(context.Context) error { return f.err }

func serve(t *testing.T, db Pinger, method, path string) *httptest.ResponseRecorder {
	t.Helper()
	router := NewRouter(config.Config{MinAppVersion: "1.2.0", CriticalUpdate: true}, db, testModules())
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, httptest.NewRequest(method, path, nil))
	return rec
}

func TestConfigReturnsTheMinimumVersion(t *testing.T) {
	rec := serve(t, fakeDB{}, http.MethodGet, "/v1/config")
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d", rec.Code)
	}
	var body appConfigResponse
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("decode: %v", err)
	}
	if body.MinVersion != "1.2.0" || !body.CriticalUpdate {
		t.Fatalf("body = %+v", body)
	}
	if rec.Header().Get("Cache-Control") != "private, no-store" {
		t.Errorf("cache-control = %q", rec.Header().Get("Cache-Control"))
	}
}

func TestHealthReportsDatabaseDown(t *testing.T) {
	rec := serve(t, fakeDB{err: errors.New("refused")}, http.MethodGet, "/healthz")
	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("status = %d, want 503", rec.Code)
	}
}

func TestEveryResponseCarriesSecurityHeaders(t *testing.T) {
	for _, path := range []string{"/v1/config", "/healthz", "/does-not-exist"} {
		rec := serve(t, fakeDB{}, http.MethodGet, path)
		if rec.Header().Get("X-Content-Type-Options") != "nosniff" {
			t.Errorf("%s: missing nosniff", path)
		}
		if rec.Header().Get("Referrer-Policy") != "no-referrer" {
			t.Errorf("%s: missing referrer policy", path)
		}
	}
}

func TestCrossOriginRequestsGetNoCORSHeaders(t *testing.T) {
	router := NewRouter(config.Config{MinAppVersion: "1.0.0"}, fakeDB{}, testModules())
	req := httptest.NewRequest(http.MethodGet, "/v1/config", nil)
	req.Header.Set("Origin", "https://evil.example")
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)
	if got := rec.Header().Get("Access-Control-Allow-Origin"); got != "" {
		t.Fatalf("Access-Control-Allow-Origin = %q, want none", got)
	}
}
