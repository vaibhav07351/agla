// Package viewer serves the page the person waiting opens from a share link (/t/{viewToken}).
// The page is static: it reads the token from its own address and polls GET /v1/view itself,
// so this package never sees trip data. Design: docs/architecture.md section 6 (share and
// viewer LLD). Security: docs/security.md 3.4.
package viewer

import (
	"embed"
	"fmt"
	"io/fs"
	"net/http"
	"path"

	"github.com/go-chi/chi/v5"

	"github.com/vaibhav/agla-server/internal/platform/httpx"
)

//go:embed static
var staticFiles embed.FS

// CSP for the viewer page and its assets: scripts, styles and data only from this origin, no
// inline code, no frames, no forms (docs/security.md 3.4).
const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; " +
	"font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"

// assetCacheControl is short because the page (never cached) and its scripts must stay in step
// after a deploy; 5 minutes still spares the server a fetch on every 10 s poll.
const assetCacheControl = "public, max-age=300"

// fontCacheControl: font files never change under the same name (a new font gets a new name).
const fontCacheControl = "public, max-age=2592000, immutable"

const packAsset = "pack.json"

var contentTypes = map[string]string{
	".mjs":   "text/javascript; charset=utf-8",
	".css":   "text/css; charset=utf-8",
	".json":  "application/json; charset=utf-8",
	".woff2": "font/woff2",
	".svg":   "image/svg+xml",
}

// robotsTxt keeps share links out of search engines even if one leaks onto a public page.
const robotsTxt = "User-agent: *\nDisallow: /t/\n"

type asset struct {
	body         []byte
	contentType  string
	cacheControl string
}

// Handler serves the viewer page, its assets and robots.txt from memory.
type Handler struct {
	page   []byte
	assets map[string]asset
}

// New loads the embedded page and assets. packJSON is the public city pack the page uses for
// station names and line colours.
func New(packJSON []byte) (*Handler, error) {
	page, err := staticFiles.ReadFile("static/index.html")
	if err != nil {
		return nil, fmt.Errorf("viewer page: %w", err)
	}
	h := &Handler{page: page, assets: map[string]asset{
		packAsset: {body: packJSON, contentType: contentTypes[".json"], cacheControl: assetCacheControl},
	}}
	entries, err := fs.ReadDir(staticFiles, "static/assets")
	if err != nil {
		return nil, fmt.Errorf("viewer assets: %w", err)
	}
	for _, e := range entries {
		name := e.Name()
		ct, ok := contentTypes[path.Ext(name)]
		if e.IsDir() || !ok || name == packAsset {
			continue
		}
		body, err := staticFiles.ReadFile("static/assets/" + name)
		if err != nil {
			return nil, fmt.Errorf("viewer asset %s: %w", name, err)
		}
		cache := assetCacheControl
		if path.Ext(name) == ".woff2" {
			cache = fontCacheControl
		}
		h.assets[name] = asset{body: body, contentType: ct, cacheControl: cache}
	}
	return h, nil
}

// Page handles GET /t/{viewToken}. It answers the same page for every token, valid or not:
// the page asks the API, so this route reveals nothing about which trips exist.
func (h *Handler) Page(w http.ResponseWriter, _ *http.Request) {
	hdr := w.Header()
	hdr.Set("Content-Security-Policy", CSP)
	hdr.Set("Content-Type", "text/html; charset=utf-8")
	// The address holds the link secret: no browser or proxy may keep a copy.
	hdr.Set("Cache-Control", "no-store")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(h.page) // a failed write means the client went away; nothing to do
}

// Asset handles GET /t/assets/{file}. Only files known at start-up are served (looked up by
// exact name), so no request path ever reaches the file system.
func (h *Handler) Asset(w http.ResponseWriter, r *http.Request) {
	a, ok := h.assets[chi.URLParam(r, "file")]
	if !ok {
		httpx.WriteError(w, r, httpx.ErrNotFound)
		return
	}
	hdr := w.Header()
	hdr.Set("Content-Security-Policy", CSP)
	hdr.Set("Content-Type", a.contentType)
	hdr.Set("Cache-Control", a.cacheControl)
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(a.body)
}

// Robots handles GET /robots.txt.
func (h *Handler) Robots(w http.ResponseWriter, _ *http.Request) {
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	w.Header().Set("Cache-Control", assetCacheControl)
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write([]byte(robotsTxt))
}
