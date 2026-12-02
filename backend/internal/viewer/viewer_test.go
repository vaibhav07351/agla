package viewer

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
)

func newRouter(t *testing.T) http.Handler {
	t.Helper()
	h, err := New([]byte(`{"version":"test","lines":[],"stations":{}}`))
	if err != nil {
		t.Fatalf("New: %v", err)
	}
	r := chi.NewRouter()
	r.Get("/robots.txt", h.Robots)
	r.Get("/t/assets/{file}", h.Asset)
	r.Get("/t/{viewToken}", h.Page)
	return r
}

func get(t *testing.T, h http.Handler, path string) *httptest.ResponseRecorder {
	t.Helper()
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, path, nil))
	return rec
}

func TestPageIsServedForAnyTokenWithStrictHeaders(t *testing.T) {
	h := newRouter(t)
	for _, token := range []string{strings.Repeat("A", 43), "not-a-real-token"} {
		rec := get(t, h, "/t/"+token)
		if rec.Code != http.StatusOK {
			t.Fatalf("%s: status %d", token, rec.Code)
		}
		if got := rec.Header().Get("Content-Security-Policy"); got != CSP {
			t.Errorf("CSP = %q", got)
		}
		if rec.Header().Get("Cache-Control") != "no-store" {
			t.Errorf("page must not be cached: %q", rec.Header().Get("Cache-Control"))
		}
		body := rec.Body.String()
		// No inline script or style: the CSP would block them, and they must not exist.
		if strings.Contains(body, "<script>") || strings.Contains(body, "style=") || strings.Contains(body, "<style") {
			t.Error("page contains inline script or style")
		}
		if !strings.Contains(body, `src="/t/assets/viewer.mjs"`) {
			t.Error("page does not load viewer.mjs")
		}
	}
}

func TestEveryAssetThePageNeedsIsServedWithItsType(t *testing.T) {
	h := newRouter(t)
	want := map[string]string{
		"viewer.mjs":                  "text/javascript; charset=utf-8",
		"estimate.mjs":                "text/javascript; charset=utf-8",
		"strings.mjs":                 "text/javascript; charset=utf-8",
		"viewer.css":                  "text/css; charset=utf-8",
		"pack.json":                   "application/json; charset=utf-8",
		"baloo2-800-latin.woff2":      "font/woff2",
		"baloo2-800-devanagari.woff2": "font/woff2",
		"hind-400-latin.woff2":        "font/woff2",
		"hind-600-devanagari.woff2":   "font/woff2",
		"icon.svg":                    "image/svg+xml",
	}
	for name, ct := range want {
		rec := get(t, h, "/t/assets/"+name)
		if rec.Code != http.StatusOK || rec.Header().Get("Content-Type") != ct {
			t.Errorf("%s: status %d, type %q", name, rec.Code, rec.Header().Get("Content-Type"))
		}
		if rec.Body.Len() == 0 {
			t.Errorf("%s: empty body", name)
		}
	}
	if rec := get(t, h, "/t/assets/pack.json"); !strings.Contains(rec.Body.String(), `"version":"test"`) {
		t.Errorf("pack.json is not the pack passed to New: %s", rec.Body.String())
	}
}

func TestOnlyKnownAssetsAreServed(t *testing.T) {
	h := newRouter(t)
	for _, path := range []string{
		"/t/assets/viewer.go",
		"/t/assets/..%2Fviewer.go",
		"/t/assets/%2e%2e%2fviewer_test.go",
		"/t/assets/index.html",
		"/t/assets/OFL-hind.txt",
		"/t/assets/nope.mjs",
	} {
		if rec := get(t, h, path); rec.Code != http.StatusNotFound {
			t.Errorf("%s: status %d, want 404", path, rec.Code)
		}
	}
}

func TestRobotsKeepsShareLinksOutOfSearch(t *testing.T) {
	rec := get(t, newRouter(t), "/robots.txt")
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "Disallow: /t/") {
		t.Fatalf("robots = %d %q", rec.Code, rec.Body.String())
	}
}
