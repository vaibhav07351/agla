// Package app composes the platform and the domain modules into one HTTP handler.
// Adding a module means adding a few lines here; main.go never changes.
package app

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"net/http"
	"regexp"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/vaibhav/agla-server/internal/citypack"
	"github.com/vaibhav/agla-server/internal/platform/config"
	"github.com/vaibhav/agla-server/internal/platform/httpx"
	"github.com/vaibhav/agla-server/internal/trips"
	"github.com/vaibhav/agla-server/internal/viewer"
)

// configRateLimit: the app asks for /v1/config at start and on every return to the
// foreground; 60 a minute per IP is far above normal use (docs/security.md 3.5).
const (
	configRateLimit  = 60
	configRateWindow = time.Minute
)

// Trip sharing limits (docs/security.md 3.5). Status updates are limited per trip: the phone
// sends one per station at most, so more than one every 3 s is a bug or abuse.
const (
	createTripLimit  = 30
	createTripWindow = time.Hour
	// One phone starting more than 10 shared trips an hour is a bug or abuse. The install id
	// can be faked, so the per-IP limit above stays as the real backstop.
	createPerInstallLimit = 10
	statusLimit           = 1
	statusWindow          = 3 * time.Second
	endTripLimit          = 60
	endTripWindow         = time.Hour
	viewLimit             = 30
	viewWindow            = time.Minute
	// The viewer page and its assets: one page load fetches about 8 files, a few reloads a
	// minute is normal; assets are cached by the browser after the first load.
	pageLimit  = 120
	pageWindow = time.Minute
)

// installIDPattern is the shape the app sends (a v4 UUID). Anything else is ignored, so the
// header cannot be used to stuff the limiter with arbitrary keys.
var installIDPattern = regexp.MustCompile(`^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$`)

// Pinger is what the health check needs from the database (a *pgxpool.Pool satisfies it).
type Pinger interface {
	Ping(ctx context.Context) error
}

// Modules are the domain handlers the router mounts.
type Modules struct {
	Trips  *trips.Handler
	Viewer *viewer.Handler
}

// New builds the production handler from config and the database pool, plus the background
// jobs to run until shutdown (the trip purge).
func New(cfg config.Config, pool *pgxpool.Pool) (http.Handler, func(context.Context), error) {
	pack, err := citypack.Load()
	if err != nil {
		return nil, nil, err
	}
	svc := trips.NewService(trips.NewPgRepository(pool), pack, cfg.PublicBaseURL, time.Now)
	report := func(ctx context.Context, err error) {
		if httpx.ReportError != nil {
			httpx.ReportError(ctx, err)
		}
	}
	jobs := func(ctx context.Context) { trips.RunPurge(ctx, svc, report) }
	page, err := viewer.New(citypack.JSON())
	if err != nil {
		return nil, nil, err
	}
	return NewRouter(cfg, pool, Modules{Trips: trips.NewHandler(svc), Viewer: page}), jobs, nil
}

// NewRouter wires every module and returns the full HTTP handler.
// No CORS middleware on purpose: the trip viewer is served from this same origin, so the
// browser's same-origin policy blocks every other site from reading API responses.
func NewRouter(cfg config.Config, db Pinger, m Modules) http.Handler {
	configLimiter := httpx.NewRateLimiter(configRateLimit, configRateWindow)
	createLimiter := httpx.NewRateLimiter(createTripLimit, createTripWindow)
	installLimiter := httpx.NewRateLimiter(createPerInstallLimit, createTripWindow)
	statusLimiter := httpx.NewRateLimiter(statusLimit, statusWindow)
	endLimiter := httpx.NewRateLimiter(endTripLimit, endTripWindow)
	viewLimiter := httpx.NewRateLimiter(viewLimit, viewWindow)
	pageLimiter := httpx.NewRateLimiter(pageLimit, pageWindow)

	r := chi.NewRouter()
	r.Use(httpx.RequestIDMiddleware, httpx.AccessLog, httpx.Recoverer, httpx.SecurityHeaders)
	r.Get("/healthz", healthHandler(db))
	r.With(pageLimiter.Middleware).Get("/robots.txt", m.Viewer.Robots)
	r.Route("/t", func(t chi.Router) {
		t.Use(pageLimiter.Middleware)
		t.Get("/assets/{file}", m.Viewer.Asset)
		t.Get("/{viewToken}", m.Viewer.Page)
	})
	r.Route("/v1", func(v1 chi.Router) {
		v1.With(configLimiter.Middleware).Get("/config", configHandler(cfg))
		v1.With(createLimiter.Middleware, installLimiter.MiddlewareBy(installID)).Post("/trips", m.Trips.Create)
		v1.With(statusLimiter.MiddlewareBy(tripAndToken)).Put("/trips/{tripId}/status", m.Trips.UpdateStatus)
		v1.With(endLimiter.Middleware).Delete("/trips/{tripId}", m.Trips.End)
		v1.With(viewLimiter.Middleware).Get("/view/{viewToken}", m.Trips.View)
	})
	return r
}

// tripAndToken keys the status limit by trip AND presented token (hashed, never kept raw), so
// someone who learns a trip id but not its token cannot use up the rider's update quota.
func tripAndToken(r *http.Request) string {
	sum := sha256.Sum256([]byte(r.Header.Get("Authorization")))
	return chi.URLParam(r, "tripId") + "|" + hex.EncodeToString(sum[:8])
}

// installID keys the per-install trip creation limit. Without a well-formed id the limiter
// falls back to the client IP (httpx.RateLimiter.MiddlewareBy), so the limit still applies.
func installID(r *http.Request) string {
	id := r.Header.Get("X-Install-Id")
	if !installIDPattern.MatchString(id) {
		return ""
	}
	return "install|" + id
}

func healthHandler(db Pinger) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if err := db.Ping(r.Context()); err != nil {
			httpx.WriteJSON(w, http.StatusServiceUnavailable, map[string]string{"status": "db_down"})
			return
		}
		httpx.WriteJSON(w, http.StatusOK, map[string]string{"status": "ok"})
	}
}

type appConfigResponse struct {
	MinVersion     string `json:"minVersion"`
	CriticalUpdate bool   `json:"criticalUpdate"`
}

func configHandler(cfg config.Config) http.HandlerFunc {
	body := appConfigResponse{MinVersion: cfg.MinAppVersion, CriticalUpdate: cfg.CriticalUpdate}
	return func(w http.ResponseWriter, _ *http.Request) {
		httpx.WriteJSON(w, http.StatusOK, body)
	}
}
