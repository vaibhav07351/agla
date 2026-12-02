package trips

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/vaibhav/agla-server/internal/platform/httpx"
)

// Riya, Yellow Line, Kashmere Gate 9:02 to Hauz Khas: 14 stops (13 rides), alarm at index 12.
var riyaRoute = func() []string {
	r := make([]string, 14)
	for i := range r {
		r[i] = "ok:" + string(rune('a'+i))
	}
	return r
}()

type fixture struct {
	svc   *Service
	repo  *memRepo
	clock *clock
}

func newFixture() fixture {
	c := &clock{t: time.Date(2026, 12, 1, 3, 32, 0, 0, time.UTC)} // 9:02 IST
	repo := newMemRepo()
	return fixture{svc: NewService(repo, fakeRoutes{}, "https://agla.example", c.now), repo: repo, clock: c}
}

func (f fixture) create(t *testing.T) Created {
	t.Helper()
	created, err := f.svc.Create(context.Background(), CreateInput{
		PackVersion: "pack-1", Route: riyaRoute, AlarmAt: 12, DisplayName: " Riya ",
	})
	if err != nil {
		t.Fatalf("create: %v", err)
	}
	return created
}

func (f fixture) status(seq, index int, state State) StatusInput {
	return StatusInput{Seq: seq, StationIndex: index, State: state, Confidence: 80, At: f.clock.now()}
}

func wantAPIError(t *testing.T, err error, status int) {
	t.Helper()
	var apiErr *httpx.APIError
	if !errors.As(err, &apiErr) || apiErr.Status != status {
		t.Fatalf("err = %v, want API error with status %d", err, status)
	}
}

func TestCreateIssuesTokensAndStoresOnlyHashes(t *testing.T) {
	f := newFixture()
	created := f.create(t)

	if !wellFormedToken(created.WriteToken) || !validTripID(created.TripID) {
		t.Fatalf("bad token or id: %+v", created)
	}
	viewToken := strings.TrimPrefix(created.ViewURL, "https://agla.example/t/")
	if !wellFormedToken(viewToken) || viewToken == created.WriteToken {
		t.Fatalf("view url = %q", created.ViewURL)
	}
	stored := f.repo.trips[created.TripID]
	for _, b := range [][]byte{stored.WriteTokenHash, stored.ViewTokenHash} {
		if strings.Contains(string(b), created.WriteToken) || strings.Contains(string(b), viewToken) {
			t.Fatal("a raw token was stored")
		}
	}
	if !tokenMatches(created.WriteToken, stored.WriteTokenHash) || !tokenMatches(viewToken, stored.ViewTokenHash) {
		t.Fatal("stored hashes do not match the issued tokens")
	}
	if stored.DisplayName == nil || *stored.DisplayName != "Riya" {
		t.Fatalf("display name = %v", stored.DisplayName)
	}
	// 13 rides x 60 s + 30 min margin.
	if want := f.clock.now().Add(13*time.Minute + expiryMargin); !created.ExpiresAt.Equal(want) {
		t.Fatalf("expires = %v, want %v", created.ExpiresAt, want)
	}
}

func TestCreateCapsTheLinkAtThreeHours(t *testing.T) {
	f := newFixture()
	long := make([]string, 200)
	for i := range long {
		long[i] = "ok:x"
	}
	created, err := f.svc.Create(context.Background(), CreateInput{PackVersion: "pack-1", Route: long, AlarmAt: 1})
	if err != nil {
		t.Fatal(err)
	}
	if want := f.clock.now().Add(MaxTripDuration); !created.ExpiresAt.Equal(want) {
		t.Fatalf("expires = %v, want %v", created.ExpiresAt, want)
	}
}

func TestCreateRejectsBadInput(t *testing.T) {
	cases := map[string]struct {
		in     CreateInput
		status int
	}{
		"old pack":           {CreateInput{PackVersion: "pack-0", Route: riyaRoute}, 422},
		"bad route":          {CreateInput{PackVersion: "pack-1", Route: []string{"ok:a", "evil"}}, 400},
		"alarm past the end": {CreateInput{PackVersion: "pack-1", Route: riyaRoute, AlarmAt: 14}, 400},
		"negative alarm":     {CreateInput{PackVersion: "pack-1", Route: riyaRoute, AlarmAt: -1}, 400},
		"name with digits":   {CreateInput{PackVersion: "pack-1", Route: riyaRoute, DisplayName: "Riya2"}, 400},
		"name with markup":   {CreateInput{PackVersion: "pack-1", Route: riyaRoute, DisplayName: "<b>Riya</b>"}, 400},
		"name too long":      {CreateInput{PackVersion: "pack-1", Route: riyaRoute, DisplayName: strings.Repeat("a", 31)}, 400},
	}
	for name, c := range cases {
		f := newFixture()
		_, err := f.svc.Create(context.Background(), c.in)
		if err == nil {
			t.Errorf("%s: accepted", name)
			continue
		}
		var apiErr *httpx.APIError
		if !errors.As(err, &apiErr) || apiErr.Status != c.status {
			t.Errorf("%s: err = %v, want %d", name, err, c.status)
		}
		if len(f.repo.trips) != 0 {
			t.Errorf("%s: a trip was stored", name)
		}
	}
}

func TestCreateAcceptsHindiNames(t *testing.T) {
	f := newFixture()
	_, err := f.svc.Create(context.Background(), CreateInput{
		PackVersion: "pack-1", Route: riyaRoute, AlarmAt: 12, DisplayName: "रिया शर्मा",
	})
	if err != nil {
		t.Fatalf("Hindi name rejected: %v", err)
	}
}

func TestStatusUpdatesAreOrderedBySeq(t *testing.T) {
	f := newFixture()
	created := f.create(t)
	ctx := context.Background()

	f.clock.advance(12 * time.Minute)
	if err := f.svc.UpdateStatus(ctx, created.TripID, created.WriteToken, f.status(7, 5, StateRiding)); err != nil {
		t.Fatalf("update: %v", err)
	}
	// A retried older update after a tunnel must not overwrite the newer position.
	wantAPIError(t, f.svc.UpdateStatus(ctx, created.TripID, created.WriteToken, f.status(6, 4, StateRiding)), 409)
	wantAPIError(t, f.svc.UpdateStatus(ctx, created.TripID, created.WriteToken, f.status(7, 5, StateRiding)), 409)
	if got := f.repo.trips[created.TripID].Status; got.Seq != 7 || got.StationIndex != 5 {
		t.Fatalf("status = %+v", got)
	}
}

func TestStatusRaceLostIsStale(t *testing.T) {
	f := newFixture()
	created := f.create(t)
	f.repo.forceStale = true
	wantAPIError(t, f.svc.UpdateStatus(context.Background(), created.TripID, created.WriteToken,
		f.status(1, 0, StateRiding)), 409)
}

// IDOR: a valid token for one trip must not touch another trip, and the answer must not
// reveal whether the other trip exists.
func TestAnotherTripsTokenIsNotFound(t *testing.T) {
	f := newFixture()
	riya := f.create(t)
	other := f.create(t)
	ctx := context.Background()

	wantAPIError(t, f.svc.UpdateStatus(ctx, riya.TripID, other.WriteToken, f.status(1, 1, StateRiding)), 404)
	wantAPIError(t, f.svc.End(ctx, riya.TripID, other.WriteToken), 404)
	wantAPIError(t, f.svc.UpdateStatus(ctx, "00000000-0000-4000-8000-000000000000", riya.WriteToken,
		f.status(1, 1, StateRiding)), 404)
	wantAPIError(t, f.svc.UpdateStatus(ctx, "not-a-uuid", riya.WriteToken, f.status(1, 1, StateRiding)), 404)
	wantAPIError(t, f.svc.UpdateStatus(ctx, riya.TripID, "short", f.status(1, 1, StateRiding)), 404)
	if f.repo.trips[riya.TripID].Status != nil || f.repo.trips[riya.TripID].EndedAt != nil {
		t.Fatal("trip was changed with the wrong token")
	}
}

func TestStatusRejectsOutOfRangeValues(t *testing.T) {
	f := newFixture()
	created := f.create(t)
	now := f.clock.now()
	cases := map[string]StatusInput{
		"seq zero":           {Seq: 0, StationIndex: 1, State: StateRiding, Confidence: 50, At: now},
		"index past route":   {Seq: 1, StationIndex: 14, State: StateRiding, Confidence: 50, At: now},
		"negative index":     {Seq: 1, StationIndex: -1, State: StateRiding, Confidence: 50, At: now},
		"unknown state":      {Seq: 1, StationIndex: 1, State: "teleported", Confidence: 50, At: now},
		"confidence 101":     {Seq: 1, StationIndex: 1, State: StateRiding, Confidence: 101, At: now},
		"time in the future": {Seq: 1, StationIndex: 1, State: StateRiding, Confidence: 50, At: now.Add(time.Hour)},
		"before the trip":    {Seq: 1, StationIndex: 1, State: StateRiding, Confidence: 50, At: now.Add(-time.Hour)},
	}
	for name, in := range cases {
		err := f.svc.UpdateStatus(context.Background(), created.TripID, created.WriteToken, in)
		var apiErr *httpx.APIError
		if !errors.As(err, &apiErr) || apiErr.Status != 400 {
			t.Errorf("%s: err = %v, want 400", name, err)
		}
	}
}

func TestArrivedShortensTheLinkAndExpiredTripsAreGone(t *testing.T) {
	f := newFixture()
	created := f.create(t)
	ctx := context.Background()
	viewToken := strings.TrimPrefix(created.ViewURL, "https://agla.example/t/")

	f.clock.advance(26 * time.Minute) // 9:28, Hauz Khas
	if err := f.svc.UpdateStatus(ctx, created.TripID, created.WriteToken, f.status(30, 13, StateArrived)); err != nil {
		t.Fatal(err)
	}
	if got := f.repo.trips[created.TripID].ExpiresAt; !got.Equal(f.clock.now().Add(afterArrival)) {
		t.Fatalf("expires = %v", got)
	}
	f.clock.advance(afterArrival)
	if _, err := f.svc.View(ctx, viewToken); !errors.Is(err, ErrNotFound) {
		t.Fatalf("view after expiry: %v", err)
	}
	wantAPIError(t, f.svc.UpdateStatus(ctx, created.TripID, created.WriteToken, f.status(31, 13, StateArrived)), 404)
}

func TestViewIsCachedAndEndingTakesEffectAtOnce(t *testing.T) {
	f := newFixture()
	created := f.create(t)
	ctx := context.Background()
	viewToken := strings.TrimPrefix(created.ViewURL, "https://agla.example/t/")

	for i := 0; i < 5; i++ {
		v, err := f.svc.View(ctx, viewToken)
		if err != nil || v.DisplayName == nil || *v.DisplayName != "Riya" || len(v.Route) != 14 {
			t.Fatalf("view = %+v, %v", v, err)
		}
	}
	if f.repo.viewReads != 1 {
		t.Fatalf("database reads = %d, want 1 (cached)", f.repo.viewReads)
	}
	f.clock.advance(viewCacheTTL)
	if _, err := f.svc.View(ctx, viewToken); err != nil || f.repo.viewReads != 2 {
		t.Fatalf("cache did not expire: reads = %d, err = %v", f.repo.viewReads, err)
	}

	if err := f.svc.End(ctx, created.TripID, created.WriteToken); err != nil {
		t.Fatal(err)
	}
	if _, err := f.svc.View(ctx, viewToken); !errors.Is(err, ErrNotFound) {
		t.Fatalf("view after end: %v", err)
	}
	if err := f.svc.End(ctx, created.TripID, created.WriteToken); err != nil {
		t.Fatalf("second end should be a no-op: %v", err)
	}
	wantAPIError(t, f.svc.UpdateStatus(ctx, created.TripID, created.WriteToken, f.status(1, 1, StateRiding)), 404)
}

func TestViewRejectsUnknownAndMalformedTokens(t *testing.T) {
	f := newFixture()
	f.create(t)
	other, _, err := newToken()
	if err != nil {
		t.Fatal(err)
	}
	for _, token := range []string{other, "", "abc", strings.Repeat("!", encodedTokenLen)} {
		if _, err := f.svc.View(context.Background(), token); !errors.Is(err, ErrNotFound) {
			t.Errorf("token %q: err = %v", token, err)
		}
	}
}

func TestPurgeDeletesOnlyTripsPastRetention(t *testing.T) {
	f := newFixture()
	ctx := context.Background()
	old := f.create(t)
	if err := f.svc.End(ctx, old.TripID, old.WriteToken); err != nil {
		t.Fatal(err)
	}
	f.clock.advance(Retention + time.Minute)
	fresh := f.create(t)

	n, err := f.svc.PurgeExpired(ctx, Retention)
	if err != nil || n != 1 {
		t.Fatalf("purged %d, err %v", n, err)
	}
	if _, ok := f.repo.trips[fresh.TripID]; !ok {
		t.Fatal("a live trip was purged")
	}
	if _, ok := f.repo.trips[old.TripID]; ok {
		t.Fatal("the old trip was kept")
	}
}

func TestStorageFailuresAreNotClientErrors(t *testing.T) {
	f := newFixture()
	f.repo.failWith = errors.New("connection refused")
	_, err := f.svc.Create(context.Background(), CreateInput{PackVersion: "pack-1", Route: riyaRoute, AlarmAt: 12})
	var apiErr *httpx.APIError
	if err == nil || errors.As(err, &apiErr) {
		t.Fatalf("err = %v, want an internal error (500), not a client error", err)
	}
}

func TestViewCarriesTimetableSecondsPerStop(t *testing.T) {
	f := newFixture()
	created := f.create(t)
	v, err := f.svc.View(context.Background(), strings.TrimPrefix(created.ViewURL, "https://agla.example/t/"))
	if err != nil {
		t.Fatal(err)
	}
	if len(v.ElapsedSeconds) != 14 || v.ElapsedSeconds[0] != 0 || v.ElapsedSeconds[13] != 13*60 {
		t.Fatalf("elapsed = %v, want 0..780 for 14 stops", v.ElapsedSeconds)
	}
}

// A trip made just before a pack update keeps working; the viewer only loses estimates.
func TestViewOfATripFromAnOlderPackHasNoElapsedSeconds(t *testing.T) {
	f := newFixture()
	viewToken, viewHash, err := newToken()
	if err != nil {
		t.Fatal(err)
	}
	now := f.clock.now()
	old := Trip{
		ID: "00000000-0000-4000-8000-000000000001", WriteTokenHash: []byte("w"), ViewTokenHash: viewHash,
		PackVersion: "pack-0", Route: riyaRoute, AlarmAt: 12, CreatedAt: now, ExpiresAt: now.Add(time.Hour),
	}
	if err := f.repo.Create(context.Background(), old); err != nil {
		t.Fatal(err)
	}
	v, err := f.svc.View(context.Background(), viewToken)
	if err != nil || v.ElapsedSeconds != nil || len(v.Route) != 14 {
		t.Fatalf("view = %+v, %v; want the trip without elapsed seconds", v, err)
	}
}
