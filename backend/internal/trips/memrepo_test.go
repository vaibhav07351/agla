package trips

import (
	"context"
	"errors"
	"sync"
	"time"
)

// memRepo is an in-memory Repository with the same conditions as the SQL in pgrepo.go, so the
// service tests exercise the real rules. pgrepo itself is tested against Postgres.
type memRepo struct {
	mu        sync.Mutex
	trips     map[string]Trip
	viewReads int
	// forceStale makes the next UpdateStatus lose a race (a newer update landed meanwhile).
	forceStale bool
	failWith   error
}

func newMemRepo() *memRepo { return &memRepo{trips: map[string]Trip{}} }

func (m *memRepo) Create(_ context.Context, t Trip) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.failWith != nil {
		return m.failWith
	}
	if _, dup := m.trips[t.ID]; dup {
		return errors.New("duplicate id")
	}
	m.trips[t.ID] = t
	return nil
}

func (m *memRepo) Get(_ context.Context, id string) (Trip, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.failWith != nil {
		return Trip{}, m.failWith
	}
	t, ok := m.trips[id]
	if !ok {
		return Trip{}, ErrNoTrip
	}
	return t, nil
}

func (m *memRepo) GetByViewHash(_ context.Context, viewHash []byte) (Trip, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.viewReads++
	for _, t := range m.trips {
		if string(t.ViewTokenHash) == string(viewHash) {
			return t, nil
		}
	}
	return Trip{}, ErrNoTrip
}

func (m *memRepo) UpdateStatus(_ context.Context, id string, s Status, expiresAt, now time.Time) (bool, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	t, ok := m.trips[id]
	if m.forceStale {
		m.forceStale = false
		return false, nil
	}
	if !ok || t.lastSeq() >= s.Seq || t.EndedAt != nil || !t.ExpiresAt.After(now) {
		return false, nil
	}
	st := s
	t.Status = &st
	t.ExpiresAt = expiresAt
	m.trips[id] = t
	return true, nil
}

func (m *memRepo) End(_ context.Context, id string, now time.Time) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	t, ok := m.trips[id]
	if ok && t.EndedAt == nil {
		ended := now
		t.EndedAt = &ended
		m.trips[id] = t
	}
	return nil
}

func (m *memRepo) PurgeExpiredBefore(_ context.Context, cutoff time.Time) (int64, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var n int64
	for id, t := range m.trips {
		if t.ExpiresAt.Before(cutoff) || (t.EndedAt != nil && t.EndedAt.Before(cutoff)) {
			delete(m.trips, id)
			n++
		}
	}
	return n, nil
}

// fakeRoutes accepts any route whose stops all start with "ok:" and times it at 60 s a stop.
type fakeRoutes struct{}

func (fakeRoutes) Version() string { return "pack-1" }

func (fakeRoutes) RouteElapsed(route []string) ([]int, error) {
	if len(route) < 2 {
		return nil, errors.New("too short")
	}
	elapsed := make([]int, len(route))
	for i, id := range route {
		if len(id) < 3 || id[:3] != "ok:" {
			return nil, errors.New("bad station")
		}
		elapsed[i] = 60 * i
	}
	return elapsed, nil
}

// clock is a controllable time source.
type clock struct{ t time.Time }

func (c *clock) now() time.Time          { return c.t }
func (c *clock) advance(d time.Duration) { c.t = c.t.Add(d) }
