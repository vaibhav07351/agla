package trips

import (
	"context"
	"log/slog"
	"time"
)

const (
	// Retention is how long a trip is kept after it expires or ends (docs/security.md 3.8).
	Retention = 24 * time.Hour
	// purgeEvery is how often the purge runs.
	purgeEvery = time.Hour
	// purgeTimeout bounds one run so a slow database never stacks runs up.
	purgeTimeout = 30 * time.Second
)

// RunPurge deletes old trips once at start and then every hour until ctx is cancelled.
// A failed run is logged and reported; the next run tries again (deleting is idempotent).
func RunPurge(ctx context.Context, svc *Service, report func(context.Context, error)) {
	ticker := time.NewTicker(purgeEvery)
	defer ticker.Stop()
	for {
		purgeOnce(ctx, svc, report)
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

func purgeOnce(ctx context.Context, svc *Service, report func(context.Context, error)) {
	runCtx, cancel := context.WithTimeout(ctx, purgeTimeout)
	defer cancel()
	n, err := svc.PurgeExpired(runCtx, Retention)
	if err != nil {
		if ctx.Err() != nil {
			return // shutting down
		}
		slog.Error("trip purge failed", "error", err)
		if report != nil {
			report(ctx, err)
		}
		return
	}
	if n > 0 {
		slog.Info("trip purge", "deleted", n)
	}
}
