package trips

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

// DB is the part of a pgx pool the repository uses (*pgxpool.Pool satisfies it).
type DB interface {
	Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error)
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

// PgRepository stores trips in PostgreSQL. Every query is parameterised.
type PgRepository struct {
	db DB
}

// NewPgRepository returns a repository over db.
func NewPgRepository(db DB) *PgRepository {
	return &PgRepository{db: db}
}

const tripColumns = `id::text, write_token_hash, view_token_hash, pack_version, route, alarm_at,
	display_name, last_seq, last_station, last_state, last_confidence, last_at,
	created_at, expires_at, ended_at`

// Create inserts a new trip.
func (p *PgRepository) Create(ctx context.Context, t Trip) error {
	_, err := p.db.Exec(ctx, `
		INSERT INTO trips (id, write_token_hash, view_token_hash, pack_version, route, alarm_at,
			display_name, created_at, expires_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
		t.ID, t.WriteTokenHash, t.ViewTokenHash, t.PackVersion, t.Route, t.AlarmAt,
		t.DisplayName, t.CreatedAt, t.ExpiresAt)
	if err != nil {
		return fmt.Errorf("insert trip: %w", err)
	}
	return nil
}

// Get reads a trip by id.
func (p *PgRepository) Get(ctx context.Context, id string) (Trip, error) {
	return scanTrip(p.db.QueryRow(ctx, `SELECT `+tripColumns+` FROM trips WHERE id = $1`, id))
}

// GetByViewHash reads a trip by the hash of its view token (unique index).
func (p *PgRepository) GetByViewHash(ctx context.Context, viewHash []byte) (Trip, error) {
	return scanTrip(p.db.QueryRow(ctx,
		`SELECT `+tripColumns+` FROM trips WHERE view_token_hash = $1`, viewHash))
}

// UpdateStatus applies the update only if it is newer than the stored one and the trip is
// still live, in one statement, so two racing retries can never both win.
func (p *PgRepository) UpdateStatus(ctx context.Context, id string, s Status, expiresAt, now time.Time) (bool, error) {
	tag, err := p.db.Exec(ctx, `
		UPDATE trips
		SET last_seq = $2, last_station = $3, last_state = $4, last_confidence = $5,
			last_at = $6, expires_at = $7
		WHERE id = $1 AND last_seq < $2 AND ended_at IS NULL AND expires_at > $8`,
		id, s.Seq, s.StationIndex, string(s.State), s.Confidence, s.At, expiresAt, now)
	if err != nil {
		return false, fmt.Errorf("update trip status: %w", err)
	}
	return tag.RowsAffected() == 1, nil
}

// End marks the trip ended; repeating it keeps the first end time.
func (p *PgRepository) End(ctx context.Context, id string, now time.Time) error {
	if _, err := p.db.Exec(ctx,
		`UPDATE trips SET ended_at = $2 WHERE id = $1 AND ended_at IS NULL`, id, now); err != nil {
		return fmt.Errorf("end trip: %w", err)
	}
	return nil
}

// PurgeExpiredBefore deletes trips that expired, or were ended, before cutoff.
func (p *PgRepository) PurgeExpiredBefore(ctx context.Context, cutoff time.Time) (int64, error) {
	tag, err := p.db.Exec(ctx,
		`DELETE FROM trips WHERE expires_at < $1 OR ended_at < $1`, cutoff)
	if err != nil {
		return 0, fmt.Errorf("purge trips: %w", err)
	}
	return tag.RowsAffected(), nil
}

func scanTrip(row pgx.Row) (Trip, error) {
	var (
		t          Trip
		lastSeq    int
		station    *int16
		state      *string
		confidence *int16
		lastAt     *time.Time
		alarmAt    int16
	)
	err := row.Scan(&t.ID, &t.WriteTokenHash, &t.ViewTokenHash, &t.PackVersion, &t.Route,
		&alarmAt, &t.DisplayName, &lastSeq, &station, &state, &confidence, &lastAt,
		&t.CreatedAt, &t.ExpiresAt, &t.EndedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return Trip{}, ErrNoTrip
	}
	if err != nil {
		return Trip{}, fmt.Errorf("scan trip: %w", err)
	}
	t.AlarmAt = int(alarmAt)
	if lastSeq > 0 && station != nil && state != nil && confidence != nil && lastAt != nil {
		t.Status = &Status{
			Seq:          lastSeq,
			StationIndex: int(*station),
			State:        State(*state),
			Confidence:   int(*confidence),
			At:           lastAt.UTC(),
		}
	}
	t.CreatedAt = t.CreatedAt.UTC()
	t.ExpiresAt = t.ExpiresAt.UTC()
	return t, nil
}
