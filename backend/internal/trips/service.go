package trips

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/vaibhav/agla-server/internal/platform/httpx"
)

// Service holds the trip sharing rules. Handlers only decode, call it and encode.
type Service struct {
	repo    Repository
	routes  RouteChecker
	baseURL string
	now     func() time.Time
	views   *viewCache
}

// NewService wires the rules to storage and the city pack. baseURL is the public https
// address used to build share links; now is the clock (time.Now in production).
func NewService(repo Repository, routes RouteChecker, baseURL string, now func() time.Time) *Service {
	return &Service{repo: repo, routes: routes, baseURL: baseURL, now: now, views: newViewCache()}
}

// CreateInput is what the app sends to start sharing.
type CreateInput struct {
	PackVersion string
	Route       []string
	AlarmAt     int
	DisplayName string
}

// Created is returned once; the tokens cannot be recovered later.
type Created struct {
	TripID     string
	WriteToken string
	ViewURL    string
	ExpiresAt  time.Time
}

// StatusInput is one position update from the rider's phone.
type StatusInput struct {
	Seq          int
	StationIndex int
	State        State
	Confidence   int
	At           time.Time
}

// View is what the person following the link sees.
type View struct {
	PackVersion string
	Route       []string
	// ElapsedSeconds[i] is the timetable time from the first stop to stop i, so the viewer can
	// estimate progress between updates. Nil when the trip was made with another pack version.
	ElapsedSeconds []int
	AlarmAt        int
	DisplayName    *string
	Status         *Status
	StartedAt      time.Time
	ExpiresAt      time.Time
}

// Create validates the trip against the city pack, issues the two tokens and stores only
// their hashes. The link lives for the timetable duration plus a margin, never over 3 h.
func (s *Service) Create(ctx context.Context, in CreateInput) (Created, error) {
	if in.PackVersion != s.routes.Version() {
		return Created{}, ErrPackOutdated
	}
	elapsed, err := s.routes.RouteElapsed(in.Route)
	if err != nil {
		return Created{}, httpx.BadRequest("Route is not a valid trip.")
	}
	seconds := elapsed[len(elapsed)-1]
	if in.AlarmAt < 0 || in.AlarmAt >= len(in.Route) {
		return Created{}, httpx.BadRequest("Alarm stop is not on the route.")
	}
	name, err := cleanDisplayName(in.DisplayName)
	if err != nil {
		return Created{}, err
	}

	id, err := newTripID()
	if err != nil {
		return Created{}, err
	}
	writeToken, writeHash, err := newToken()
	if err != nil {
		return Created{}, err
	}
	viewToken, viewHash, err := newToken()
	if err != nil {
		return Created{}, err
	}
	now := s.now().UTC()
	lifetime := time.Duration(seconds)*time.Second + expiryMargin
	if lifetime > MaxTripDuration {
		lifetime = MaxTripDuration
	}
	trip := Trip{
		ID:             id,
		WriteTokenHash: writeHash,
		ViewTokenHash:  viewHash,
		PackVersion:    in.PackVersion,
		Route:          append([]string(nil), in.Route...),
		AlarmAt:        in.AlarmAt,
		DisplayName:    name,
		CreatedAt:      now,
		ExpiresAt:      now.Add(lifetime),
	}
	if err := s.repo.Create(ctx, trip); err != nil {
		return Created{}, fmt.Errorf("create trip: %w", err)
	}
	return Created{
		TripID:     id,
		WriteToken: writeToken,
		ViewURL:    s.baseURL + "/t/" + viewToken,
		ExpiresAt:  trip.ExpiresAt,
	}, nil
}

// UpdateStatus stores a newer position. Updates with an old seq are refused (409), so retries
// and out-of-order deliveries after a tunnel are safe. "arrived" shortens the link's life.
func (s *Service) UpdateStatus(ctx context.Context, tripID, writeToken string, in StatusInput) error {
	trip, err := s.authorise(ctx, tripID, writeToken)
	if err != nil {
		return err
	}
	now := s.now().UTC()
	if !trip.live(now) {
		return ErrNotFound
	}
	if err := validateStatus(trip, in, now); err != nil {
		return err
	}
	if in.Seq <= trip.lastSeq() {
		return ErrStaleSeq
	}
	expiresAt := trip.ExpiresAt
	if in.State == StateArrived && now.Add(afterArrival).Before(expiresAt) {
		expiresAt = now.Add(afterArrival)
	}
	status := Status{
		Seq:          in.Seq,
		StationIndex: in.StationIndex,
		State:        in.State,
		Confidence:   in.Confidence,
		At:           in.At.UTC(),
	}
	updated, err := s.repo.UpdateStatus(ctx, trip.ID, status, expiresAt, now)
	if err != nil {
		return fmt.Errorf("update trip status: %w", err)
	}
	if !updated {
		// A newer update (or the end of the trip) won a race since we read the row.
		return ErrStaleSeq
	}
	return nil
}

// End stops sharing now; the link answers 404 from the next poll. Safe to repeat.
func (s *Service) End(ctx context.Context, tripID, writeToken string) error {
	trip, err := s.authorise(ctx, tripID, writeToken)
	if err != nil {
		return err
	}
	if err := s.repo.End(ctx, trip.ID, s.now().UTC()); err != nil {
		return fmt.Errorf("end trip: %w", err)
	}
	s.views.forget(trip.ViewTokenHash)
	return nil
}

// View returns the trip for a view token while it is live. Unknown, expired and ended trips
// all answer ErrNotFound.
func (s *Service) View(ctx context.Context, viewToken string) (View, error) {
	if !wellFormedToken(viewToken) {
		return View{}, ErrNotFound
	}
	hash := hashToken(viewToken)
	now := s.now().UTC()
	if v, ok := s.views.get(hash, now); ok {
		return v, nil
	}
	trip, err := s.repo.GetByViewHash(ctx, hash)
	if errors.Is(err, ErrNoTrip) {
		return View{}, ErrNotFound
	}
	if err != nil {
		return View{}, fmt.Errorf("read trip for viewer: %w", err)
	}
	if !trip.live(now) {
		return View{}, ErrNotFound
	}
	v := View{
		PackVersion:    trip.PackVersion,
		Route:          trip.Route,
		ElapsedSeconds: s.elapsedFor(trip),
		AlarmAt:        trip.AlarmAt,
		DisplayName:    trip.DisplayName,
		Status:         trip.Status,
		StartedAt:      trip.CreatedAt,
		ExpiresAt:      trip.ExpiresAt,
	}
	s.views.put(hash, v, now)
	return v, nil
}

// elapsedFor times the trip's route with the current pack. A trip created with an older pack
// (the server was updated mid-trip) gets nil: the viewer then shows confirmed stops only.
func (s *Service) elapsedFor(trip Trip) []int {
	if trip.PackVersion != s.routes.Version() {
		return nil
	}
	elapsed, err := s.routes.RouteElapsed(trip.Route)
	if err != nil {
		// Cannot happen: the route was checked against this same pack version at creation.
		// Nil is still a safe answer (no estimates), so the viewer keeps working.
		return nil
	}
	return elapsed
}

// PurgeExpired deletes trips that expired more than retention ago (docs/security.md 3.8).
func (s *Service) PurgeExpired(ctx context.Context, retention time.Duration) (int64, error) {
	n, err := s.repo.PurgeExpiredBefore(ctx, s.now().UTC().Add(-retention))
	if err != nil {
		return 0, fmt.Errorf("purge expired trips: %w", err)
	}
	return n, nil
}

// authorise loads the trip and checks the write token in constant time. A malformed id, an
// unknown trip and a wrong token are indistinguishable to the caller (404, no IDOR oracle).
func (s *Service) authorise(ctx context.Context, tripID, writeToken string) (Trip, error) {
	if !validTripID(tripID) || !wellFormedToken(writeToken) {
		return Trip{}, ErrNotFound
	}
	trip, err := s.repo.Get(ctx, tripID)
	if errors.Is(err, ErrNoTrip) {
		return Trip{}, ErrNotFound
	}
	if err != nil {
		return Trip{}, fmt.Errorf("read trip: %w", err)
	}
	if !tokenMatches(writeToken, trip.WriteTokenHash) {
		return Trip{}, ErrNotFound
	}
	return trip, nil
}

func validateStatus(trip Trip, in StatusInput, now time.Time) error {
	switch {
	case in.Seq < 1 || in.Seq > maxSeq:
		return httpx.BadRequest("seq must be a positive whole number.")
	case in.StationIndex < 0 || in.StationIndex >= len(trip.Route):
		return httpx.BadRequest("stationIndex is not on the route.")
	case !in.State.valid():
		return httpx.BadRequest("state must be riding, alarm or arrived.")
	case in.Confidence < 0 || in.Confidence > 100:
		return httpx.BadRequest("confidence must be between 0 and 100.")
	case in.At.Before(trip.CreatedAt.Add(-clockSkew)) || in.At.After(now.Add(clockSkew)):
		return httpx.BadRequest("at must be during the trip.")
	}
	return nil
}

// cleanDisplayName trims the optional first name and allows only letters (any script, with
// their combining marks, e.g. Hindi matras) and spaces, max 30 characters. Empty means none.
func cleanDisplayName(raw string) (*string, error) {
	name := strings.TrimSpace(raw)
	if name == "" {
		return nil, nil
	}
	if utf8.RuneCountInString(name) > maxDisplayNameRunes {
		return nil, httpx.BadRequest("displayName is too long.")
	}
	for _, r := range name {
		if !unicode.IsLetter(r) && !unicode.IsMark(r) && r != ' ' {
			return nil, httpx.BadRequest("displayName may contain only letters and spaces.")
		}
	}
	return &name, nil
}
