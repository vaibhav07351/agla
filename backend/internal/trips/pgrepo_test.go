package trips

import (
	"context"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/vaibhav/agla-server/internal/platform/db"
)

// These tests run against a real PostgreSQL when AGLA_TEST_DATABASE_URL is set (CI starts a
// Postgres service for them). Without it they are skipped, so `go test ./...` still works on
// a machine with no database.
func testPool(t *testing.T) *pgxpool.Pool {
	t.Helper()
	url := os.Getenv("AGLA_TEST_DATABASE_URL")
	if url == "" {
		t.Skip("AGLA_TEST_DATABASE_URL not set: skipping PostgreSQL integration test")
	}
	ctx := context.Background()
	pool, err := db.Open(ctx, url)
	if err != nil {
		t.Fatalf("open: %v", err)
	}
	t.Cleanup(pool.Close)
	if err := db.Migrate(ctx, pool); err != nil {
		t.Fatalf("migrate: %v", err)
	}
	return pool
}

// newStoredTrip inserts a trip and deletes it when the test ends.
func newStoredTrip(t *testing.T, repo *PgRepository, pool *pgxpool.Pool, created, expires time.Time, name *string) Trip {
	t.Helper()
	id, err := newTripID()
	if err != nil {
		t.Fatal(err)
	}
	_, writeHash, _ := newToken()
	_, viewHash, _ := newToken()
	trip := Trip{
		ID: id, WriteTokenHash: writeHash, ViewTokenHash: viewHash, PackVersion: "pack-1",
		Route: []string{"ok:a", "ok:b", "ok:c"}, AlarmAt: 1, DisplayName: name,
		CreatedAt: created.UTC().Truncate(time.Microsecond), ExpiresAt: expires.UTC().Truncate(time.Microsecond),
	}
	if err := repo.Create(context.Background(), trip); err != nil {
		t.Fatalf("create: %v", err)
	}
	t.Cleanup(func() {
		if _, err := pool.Exec(context.Background(), `DELETE FROM trips WHERE id = $1`, id); err != nil {
			t.Errorf("cleanup: %v", err)
		}
	})
	return trip
}

func TestPgRepositoryRoundTrip(t *testing.T) {
	pool := testPool(t)
	repo := NewPgRepository(pool)
	ctx := context.Background()
	now := time.Now()
	name := "रिया"
	trip := newStoredTrip(t, repo, pool, now, now.Add(time.Hour), &name)

	got, err := repo.Get(ctx, trip.ID)
	if err != nil {
		t.Fatal(err)
	}
	if got.ID != trip.ID || len(got.Route) != 3 || got.AlarmAt != 1 || got.Status != nil ||
		got.DisplayName == nil || *got.DisplayName != name || !got.ExpiresAt.Equal(trip.ExpiresAt) {
		t.Fatalf("got %+v", got)
	}
	byView, err := repo.GetByViewHash(ctx, trip.ViewTokenHash)
	if err != nil || byView.ID != trip.ID {
		t.Fatalf("by view hash: %+v %v", byView, err)
	}
	if _, err := repo.Get(ctx, "00000000-0000-4000-8000-000000000000"); err != ErrNoTrip {
		t.Fatalf("missing trip err = %v", err)
	}
}

func TestPgRepositoryUpdateStatusRules(t *testing.T) {
	pool := testPool(t)
	repo := NewPgRepository(pool)
	ctx := context.Background()
	now := time.Now().UTC().Truncate(time.Microsecond)
	trip := newStoredTrip(t, repo, pool, now, now.Add(time.Hour), nil)

	st := Status{Seq: 7, StationIndex: 2, State: StateRiding, Confidence: 80, At: now}
	if ok, err := repo.UpdateStatus(ctx, trip.ID, st, trip.ExpiresAt, now); err != nil || !ok {
		t.Fatalf("first update: %v %v", ok, err)
	}
	older := st
	older.Seq = 6
	if ok, err := repo.UpdateStatus(ctx, trip.ID, older, trip.ExpiresAt, now); err != nil || ok {
		t.Fatalf("older seq applied: %v %v", ok, err)
	}
	got, _ := repo.Get(ctx, trip.ID)
	if got.Status == nil || got.Status.Seq != 7 || got.Status.StationIndex != 2 || got.Status.State != StateRiding {
		t.Fatalf("status = %+v", got.Status)
	}

	// After the trip expires (or ends), no update lands.
	newer := st
	newer.Seq = 8
	if ok, _ := repo.UpdateStatus(ctx, trip.ID, newer, trip.ExpiresAt, trip.ExpiresAt.Add(time.Second)); ok {
		t.Fatal("update applied to an expired trip")
	}
	first := now.Add(time.Minute)
	if err := repo.End(ctx, trip.ID, first); err != nil {
		t.Fatal(err)
	}
	if err := repo.End(ctx, trip.ID, first.Add(time.Minute)); err != nil {
		t.Fatal(err)
	}
	got, _ = repo.Get(ctx, trip.ID)
	if got.EndedAt == nil || !got.EndedAt.Equal(first) {
		t.Fatalf("ended at = %v, want the first end time", got.EndedAt)
	}
	if ok, _ := repo.UpdateStatus(ctx, trip.ID, newer, trip.ExpiresAt, now); ok {
		t.Fatal("update applied to an ended trip")
	}
}

func TestPgRepositoryPurgeKeepsLiveTrips(t *testing.T) {
	pool := testPool(t)
	repo := NewPgRepository(pool)
	ctx := context.Background()
	// A trip from 2001, long expired, and one that is live now.
	old := newStoredTrip(t, repo, pool, time.Date(2001, 1, 1, 0, 0, 0, 0, time.UTC),
		time.Date(2001, 1, 1, 1, 0, 0, 0, time.UTC), nil)
	now := time.Now()
	live := newStoredTrip(t, repo, pool, now, now.Add(time.Hour), nil)

	n, err := repo.PurgeExpiredBefore(ctx, time.Date(2001, 1, 2, 1, 0, 0, 0, time.UTC))
	if err != nil || n < 1 {
		t.Fatalf("purged %d, err %v", n, err)
	}
	if _, err := repo.Get(ctx, old.ID); err != ErrNoTrip {
		t.Fatalf("old trip still there: %v", err)
	}
	if _, err := repo.Get(ctx, live.ID); err != nil {
		t.Fatalf("live trip purged: %v", err)
	}
}
