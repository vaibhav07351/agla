// Command api runs the Agla share API.
package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/vaibhav/agla-server/internal/app"
	"github.com/vaibhav/agla-server/internal/platform/config"
	"github.com/vaibhav/agla-server/internal/platform/db"
	"github.com/vaibhav/agla-server/internal/platform/monitoring"
)

const (
	shutdownTimeout = 15 * time.Second
	// maxHeaderBytes: Agla requests carry one bearer token at most (docs/security.md 3.5).
	maxHeaderBytes = 8 << 10
)

func main() {
	slog.SetDefault(slog.New(slog.NewJSONHandler(os.Stdout, nil)))
	if err := run(); err != nil {
		slog.Error("server stopped", "error", err)
		os.Exit(1)
	}
}

func run() error {
	cfg, err := config.Load()
	if err != nil {
		return err
	}
	flush, err := monitoring.Init(cfg.SentryDSN, "agla-api")
	if err != nil {
		return err
	}
	defer flush()
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	pool, err := db.Open(ctx, cfg.DatabaseURL)
	if err != nil {
		return err
	}
	defer pool.Close()
	if err := db.Migrate(ctx, pool); err != nil {
		return err
	}

	handler, runJobs, err := app.New(cfg, pool)
	if err != nil {
		return err
	}
	jobsDone := make(chan struct{})
	go func() {
		defer close(jobsDone)
		runJobs(ctx)
	}()
	// Background jobs stop with ctx; wait for them so none is cut off mid-query on exit.
	defer func() {
		stop()
		<-jobsDone
	}()

	srv := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           handler,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       10 * time.Second,
		WriteTimeout:      10 * time.Second,
		IdleTimeout:       60 * time.Second,
		MaxHeaderBytes:    maxHeaderBytes,
	}
	errCh := make(chan error, 1)
	go func() {
		slog.Info("listening", "addr", srv.Addr)
		errCh <- srv.ListenAndServe()
	}()

	select {
	case err := <-errCh:
		if !errors.Is(err, http.ErrServerClosed) {
			return err
		}
	case <-ctx.Done():
		slog.Info("shutting down")
	}
	shutdownCtx, cancel := context.WithTimeout(context.Background(), shutdownTimeout)
	defer cancel()
	return srv.Shutdown(shutdownCtx)
}
