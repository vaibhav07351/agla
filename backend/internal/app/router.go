// Package app composes the platform and the domain modules into one HTTP handler.
// Adding a module means adding a few lines here; main.go never changes.
package app

import (
	"context"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/vaibhav/agla-server/internal/platform/config"
	"github.com/vaibhav/agla-server/internal/platform/httpx"
)

// configRateLimit: the app asks for /v1/config at start and on every return to the
// foreground; 60 a minute per IP is far above normal use (docs/security.md 3.5).
const (
	configRateLimit  = 60
	configRateWindow = time.Minute
)

// Pinger is what the health check needs from the database (a *pgxpool.Pool satisfies it).
type Pinger interface {
	Ping(ctx context.Context) error
}

// NewRouter wires every module and returns the full HTTP handler.
// No CORS middleware on purpose: the trip viewer is served from this same origin, so the
// browser's same-origin policy blocks every other site from reading API responses.
func NewRouter(cfg config.Config, db Pinger) http.Handler {
	configLimiter := httpx.NewRateLimiter(configRateLimit, configRateWindow)

	r := chi.NewRouter()
	r.Use(httpx.RequestIDMiddleware, httpx.AccessLog, httpx.Recoverer, httpx.SecurityHeaders)
	r.Get("/healthz", healthHandler(db))
	r.Route("/v1", func(v1 chi.Router) {
		v1.With(configLimiter.Middleware).Get("/config", configHandler(cfg))
	})
	return r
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
