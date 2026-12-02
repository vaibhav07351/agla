// Package trips lets a rider share a live trip: the app creates a trip, posts position updates
// with its write token, and the person waiting reads it with the view token from the link.
// Design: docs/architecture.md section 6. Security rules: docs/security.md 3.1, 3.2, 3.5.
package trips

import (
	"context"
	"errors"
	"net/http"
	"time"

	"github.com/vaibhav/agla-server/internal/platform/httpx"
)

// State is the rider's trip state as reported by the app.
type State string

const (
	StateRiding  State = "riding"
	StateAlarm   State = "alarm"
	StateArrived State = "arrived"
)

func (s State) valid() bool {
	return s == StateRiding || s == StateAlarm || s == StateArrived
}

// Limits (docs/security.md 3.1 and the trips table constraints).
const (
	// MaxTripDuration is the hard cap on how long a link stays live.
	MaxTripDuration = 3 * time.Hour
	// expiryMargin is added to the timetable duration: trains run late.
	expiryMargin = 30 * time.Minute
	// afterArrival keeps the link readable briefly so the viewer sees "arrived".
	afterArrival = 15 * time.Minute
	// clockSkew is how far a phone clock may differ from ours.
	clockSkew = time.Minute
	// maxDisplayNameRunes matches the display_name CHECK constraint.
	maxDisplayNameRunes = 30
	// maxSeq fits the Postgres integer column.
	maxSeq = 1<<31 - 1
)

// Status is the latest position the rider's phone reported. All fields are client-reported
// and validated; `At` is the phone's time of the estimate.
type Status struct {
	Seq          int
	StationIndex int
	State        State
	Confidence   int
	At           time.Time
}

// Trip is one shared trip. Token hashes are SHA-256 of the 32-byte tokens; the tokens
// themselves are never stored.
type Trip struct {
	ID             string
	WriteTokenHash []byte
	ViewTokenHash  []byte
	PackVersion    string
	Route          []string
	AlarmAt        int
	DisplayName    *string
	Status         *Status // nil until the first update
	CreatedAt      time.Time
	ExpiresAt      time.Time
	EndedAt        *time.Time
}

// live reports whether viewers and updates are still allowed at `now`.
func (t Trip) live(now time.Time) bool {
	return t.EndedAt == nil && now.Before(t.ExpiresAt)
}

// lastSeq is the sequence number of the newest accepted update (0 before any).
func (t Trip) lastSeq() int {
	if t.Status == nil {
		return 0
	}
	return t.Status.Seq
}

// Repository stores trips. Implemented by PgRepository; faked in tests.
type Repository interface {
	Create(ctx context.Context, t Trip) error
	// Get returns ErrNotFound when no trip has this id.
	Get(ctx context.Context, id string) (Trip, error)
	// GetByViewHash returns ErrNotFound when no trip has this view token hash.
	GetByViewHash(ctx context.Context, viewHash []byte) (Trip, error)
	// UpdateStatus stores s only if s.Seq is above the stored seq and the trip is live at now,
	// in one atomic statement. It reports false when nothing was updated (a racing retry).
	UpdateStatus(ctx context.Context, id string, s Status, expiresAt, now time.Time) (bool, error)
	// End marks the trip ended at now; ending an already ended trip changes nothing.
	End(ctx context.Context, id string, now time.Time) error
	// PurgeExpiredBefore deletes trips that expired before cutoff and returns how many.
	PurgeExpiredBefore(ctx context.Context, cutoff time.Time) (int64, error)
}

// RouteChecker validates routes against the server's city pack (citypack.Pack implements it).
type RouteChecker interface {
	Version() string
	// RouteElapsed returns the timetable seconds from the first stop to each stop (the last
	// value is the trip's duration), or an error if route is not a real path.
	RouteElapsed(route []string) ([]int, error)
}

// Errors returned to clients ({code, message}, docs/architecture.md section 6).
var (
	// ErrNotFound answers an unknown trip, a wrong token, and an expired or ended trip alike,
	// so nobody can probe which trips exist.
	ErrNotFound     = httpx.ErrNotFound
	ErrStaleSeq     = &httpx.APIError{Status: http.StatusConflict, Code: "stale_seq", Message: "A newer update was already received."}
	ErrPackOutdated = &httpx.APIError{Status: http.StatusUnprocessableEntity, Code: "pack_outdated", Message: "Update the app to share trips."}
)

// ErrNoTrip is what repositories return when no row matches; the service maps it to
// ErrNotFound so storage details never decide what a client sees.
var ErrNoTrip = errors.New("trip not found")
