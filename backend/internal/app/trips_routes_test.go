package app

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/vaibhav/agla-server/internal/citypack"
	"github.com/vaibhav/agla-server/internal/platform/config"
	"github.com/vaibhav/agla-server/internal/trips"
	"github.com/vaibhav/agla-server/internal/viewer"
)

// riyaTrip is the worked example: Yellow Line, Kashmere Gate to Hauz Khas, alarm at Green Park.
const riyaTrip = `{"packVersion":"%s","route":["dmrc-yellow:kashmere-gate","dmrc-yellow:chandni-chowk",
"dmrc-yellow:chawri-bazaar","dmrc-yellow:new-delhi","dmrc-yellow:rajiv-chowk","dmrc-yellow:patel-chowk",
"dmrc-yellow:central-secretariat","dmrc-yellow:udyog-bhawan","dmrc-yellow:lok-kalyan-marg",
"dmrc-yellow:jor-bagh","dmrc-yellow:dilli-haat-ina","dmrc-yellow:aiims","dmrc-yellow:green-park",
"dmrc-yellow:hauz-khas"],"alarmAt":12,"displayName":"Riya"}`

// stubRepo is a minimal in-memory trips.Repository for wiring tests.
type stubRepo struct {
	mu    sync.Mutex
	trips map[string]trips.Trip
}

func (s *stubRepo) Create(_ context.Context, t trips.Trip) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.trips[t.ID] = t
	return nil
}

func (s *stubRepo) Get(_ context.Context, id string) (trips.Trip, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if t, ok := s.trips[id]; ok {
		return t, nil
	}
	return trips.Trip{}, trips.ErrNoTrip
}

func (s *stubRepo) GetByViewHash(_ context.Context, h []byte) (trips.Trip, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, t := range s.trips {
		if string(t.ViewTokenHash) == string(h) {
			return t, nil
		}
	}
	return trips.Trip{}, trips.ErrNoTrip
}

func (s *stubRepo) UpdateStatus(_ context.Context, id string, st trips.Status, exp, _ time.Time) (bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	t := s.trips[id]
	if t.Status != nil && t.Status.Seq >= st.Seq {
		return false, nil
	}
	t.Status, t.ExpiresAt = &st, exp
	s.trips[id] = t
	return true, nil
}

func (s *stubRepo) End(_ context.Context, id string, now time.Time) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	t := s.trips[id]
	t.EndedAt = &now
	s.trips[id] = t
	return nil
}

func (s *stubRepo) PurgeExpiredBefore(context.Context, time.Time) (int64, error) { return 0, nil }

var testPack = func() *citypack.Pack {
	p, err := citypack.Load()
	if err != nil {
		panic(err)
	}
	return p
}()

func testModules() Modules {
	svc := trips.NewService(&stubRepo{trips: map[string]trips.Trip{}}, testPack, "https://agla.example", time.Now)
	page, err := viewer.New(citypack.JSON())
	if err != nil {
		panic(err)
	}
	return Modules{Trips: trips.NewHandler(svc), Viewer: page}
}

func do(t *testing.T, h http.Handler, method, path, body string, headers map[string]string) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	for k, v := range headers {
		req.Header.Set(k, v)
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

func TestTripSharingEndToEnd(t *testing.T) {
	router := NewRouter(config.Config{}, fakeDB{}, testModules())

	// Riya starts sharing.
	rec := do(t, router, http.MethodPost, "/v1/trips", strings.Replace(riyaTrip, "%s", testPack.Version(), 1), nil)
	if rec.Code != http.StatusCreated {
		t.Fatalf("create = %d %s", rec.Code, rec.Body.String())
	}
	var created struct {
		TripID, WriteToken, ViewURL string
		ExpiresAt                   time.Time
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &created); err != nil {
		t.Fatal(err)
	}
	viewPath := "/v1/view/" + strings.TrimPrefix(created.ViewURL, "https://agla.example/t/")
	auth := map[string]string{"Authorization": "Bearer " + created.WriteToken}

	// Meera opens the link before the first update.
	rec = do(t, router, http.MethodGet, viewPath, "", nil)
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `"status":null`) {
		t.Fatalf("first view = %d %s", rec.Code, rec.Body.String())
	}

	// 9:14: Rajiv Chowk (index 4).
	update := `{"seq":7,"stationIndex":4,"state":"riding","confidence":80,"at":"` +
		time.Now().UTC().Format(time.RFC3339) + `"}`
	statusPath := "/v1/trips/" + created.TripID + "/status"
	if rec = do(t, router, http.MethodPut, statusPath, update, auth); rec.Code != http.StatusNoContent {
		t.Fatalf("status = %d %s", rec.Code, rec.Body.String())
	}
	// A second update within 3 s is refused for this trip.
	rec = do(t, router, http.MethodPut, statusPath, update, auth)
	if rec.Code != http.StatusTooManyRequests || rec.Header().Get("Retry-After") == "" {
		t.Fatalf("rapid update = %d, retry-after %q", rec.Code, rec.Header().Get("Retry-After"))
	}

	// Meera polls (possibly from the 5 s cache; freshness is covered in the trips tests).
	// A repeat poll with the ETag she got answers 304 with no body.
	rec = do(t, router, http.MethodGet, viewPath, "", nil)
	etag := rec.Header().Get("ETag")
	if rec.Code != http.StatusOK || etag == "" || rec.Header().Get("X-Robots-Tag") != "noindex" {
		t.Fatalf("view = %d etag %q", rec.Code, etag)
	}
	if rec = do(t, router, http.MethodGet, viewPath, "", map[string]string{"If-None-Match": etag}); rec.Code != http.StatusNotModified {
		t.Fatalf("conditional view = %d", rec.Code)
	}

	// Riya ends sharing: the link dies at once.
	if rec = do(t, router, http.MethodDelete, "/v1/trips/"+created.TripID, "", auth); rec.Code != http.StatusNoContent {
		t.Fatalf("end = %d", rec.Code)
	}
	if rec = do(t, router, http.MethodGet, viewPath, "", nil); rec.Code != http.StatusNotFound {
		t.Fatalf("view after end = %d", rec.Code)
	}
}

// Someone who learns a trip id but not its token must not be able to use up the rider's
// one-update-per-3-seconds quota.
func TestWrongTokenCannotStarveTheRidersUpdates(t *testing.T) {
	router := NewRouter(config.Config{}, fakeDB{}, testModules())
	rec := do(t, router, http.MethodPost, "/v1/trips", strings.Replace(riyaTrip, "%s", testPack.Version(), 1), nil)
	var created struct{ TripID, WriteToken string }
	if err := json.Unmarshal(rec.Body.Bytes(), &created); err != nil || created.TripID == "" {
		t.Fatalf("create: %d %v", rec.Code, err)
	}
	statusPath := "/v1/trips/" + created.TripID + "/status"
	update := `{"seq":1,"stationIndex":0,"state":"riding","confidence":50,"at":"` +
		time.Now().UTC().Format(time.RFC3339) + `"}`

	attacker := map[string]string{"Authorization": "Bearer " + strings.Repeat("B", 43)}
	if rec = do(t, router, http.MethodPut, statusPath, update, attacker); rec.Code != http.StatusNotFound {
		t.Fatalf("attacker update = %d, want 404", rec.Code)
	}
	rider := map[string]string{"Authorization": "Bearer " + created.WriteToken}
	if rec = do(t, router, http.MethodPut, statusPath, update, rider); rec.Code != http.StatusNoContent {
		t.Fatalf("rider update after attacker = %d, want 204", rec.Code)
	}
}

func TestTripEndpointsRejectBadRequests(t *testing.T) {
	router := NewRouter(config.Config{}, fakeDB{}, testModules())
	valid := strings.Replace(riyaTrip, "%s", testPack.Version(), 1)
	someTrip := "/v1/trips/00000000-0000-4000-8000-000000000000"
	cases := []struct {
		name, method, path, body string
		headers                  map[string]string
		want                     int
	}{
		{"unknown field (server-owned)", http.MethodPost, "/v1/trips", strings.Replace(valid, `"alarmAt"`, `"lastSeq":5,"alarmAt"`, 1), nil, 400},
		{"missing alarmAt", http.MethodPost, "/v1/trips", strings.Replace(valid, `"alarmAt":12,`, ``, 1), nil, 400},
		{"oversized body", http.MethodPost, "/v1/trips", `{"packVersion":"` + strings.Repeat("a", 5000) + `"}`, nil, 413},
		{"old pack", http.MethodPost, "/v1/trips", strings.Replace(riyaTrip, "%s", "delhi-ncr-2020-01", 1), nil, 422},
		{"skipped station", http.MethodPost, "/v1/trips", strings.Replace(valid, `"dmrc-yellow:chandni-chowk",`, ``, 1), nil, 400},
		{"status without token", http.MethodPut, someTrip + "/status", `{}`, nil, 401},
		{"status with unknown trip", http.MethodPut, someTrip + "/status",
			`{"seq":1,"stationIndex":0,"state":"riding","confidence":1,"at":"2026-12-01T03:32:00Z"}`,
			map[string]string{"Authorization": "Bearer " + strings.Repeat("A", 43)}, 404},
		{"end without token", http.MethodDelete, someTrip, ``, nil, 401},
		{"view unknown token", http.MethodGet, "/v1/view/" + strings.Repeat("A", 43), ``, nil, 404},
	}
	for _, c := range cases {
		rec := do(t, router, c.method, c.path, c.body, c.headers)
		if rec.Code != c.want {
			t.Errorf("%s: status = %d, want %d (%s)", c.name, rec.Code, c.want, rec.Body.String())
		}
		if ct := rec.Header().Get("Content-Type"); rec.Code >= 400 && !strings.HasPrefix(ct, "application/json") {
			t.Errorf("%s: error content-type = %q", c.name, ct)
		}
	}
}

func TestViewerPageAndAssetsAreMounted(t *testing.T) {
	router := NewRouter(config.Config{}, fakeDB{}, testModules())
	rec := do(t, router, http.MethodGet, "/t/"+strings.Repeat("A", 43), "", nil)
	if rec.Code != http.StatusOK || rec.Header().Get("Content-Security-Policy") != viewer.CSP {
		t.Fatalf("page = %d, CSP %q", rec.Code, rec.Header().Get("Content-Security-Policy"))
	}
	// The global security headers still apply to the page.
	if rec.Header().Get("Referrer-Policy") != "no-referrer" || rec.Header().Get("X-Frame-Options") != "DENY" {
		t.Errorf("page lost the shared security headers: %v", rec.Header())
	}
	if rec = do(t, router, http.MethodGet, "/t/assets/pack.json", "", nil); rec.Code != http.StatusOK ||
		!strings.Contains(rec.Body.String(), testPack.Version()) {
		t.Fatalf("pack.json = %d", rec.Code)
	}
	if rec = do(t, router, http.MethodGet, "/robots.txt", "", nil); rec.Code != http.StatusOK {
		t.Fatalf("robots = %d", rec.Code)
	}
}

func TestTripCreationIsLimitedPerInstall(t *testing.T) {
	router := NewRouter(config.Config{}, fakeDB{}, testModules())
	body := strings.Replace(riyaTrip, "%s", testPack.Version(), 1)
	phone := map[string]string{"X-Install-Id": "3f1c2a4e-9b7d-4c1e-8a2f-6d5e4c3b2a10"}
	for i := 0; i < createPerInstallLimit; i++ {
		if rec := do(t, router, http.MethodPost, "/v1/trips", body, phone); rec.Code != http.StatusCreated {
			t.Fatalf("trip %d = %d", i+1, rec.Code)
		}
	}
	if rec := do(t, router, http.MethodPost, "/v1/trips", body, phone); rec.Code != http.StatusTooManyRequests {
		t.Fatalf("trip over the install limit = %d, want 429", rec.Code)
	}
	// Another phone behind the same IP (common on mobile networks) is not blocked by it.
	other := map[string]string{"X-Install-Id": "0a1b2c3d-4e5f-4a6b-9c7d-8e9f0a1b2c3d"}
	if rec := do(t, router, http.MethodPost, "/v1/trips", body, other); rec.Code != http.StatusCreated {
		t.Fatalf("other phone = %d, want 201", rec.Code)
	}
}

func TestMalformedInstallIDFallsBackToTheIPLimit(t *testing.T) {
	if got := installID(httptest.NewRequest(http.MethodPost, "/v1/trips", nil)); got != "" {
		t.Errorf("no header: key %q, want empty (IP fallback)", got)
	}
	for _, bad := range []string{"x", strings.Repeat("a", 500), "3F1C2A4E-9B7D-4C1E-8A2F-6D5E4C3B2A10", "../../etc"} {
		req := httptest.NewRequest(http.MethodPost, "/v1/trips", nil)
		req.Header.Set("X-Install-Id", bad)
		if got := installID(req); got != "" {
			t.Errorf("%q: key %q, want empty", bad, got)
		}
	}
}
