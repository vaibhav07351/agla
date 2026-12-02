// Package citypack holds the server's copy of the city pack (lines, stations, seconds between
// stations, interchanges) and checks shared trips against it, so the server never trusts a
// station id or a route sent by a client (docs/security.md 3.2).
package citypack

import (
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
)

// packJSON is written by frontend/scripts/build-cities and must match the app's copy byte for
// byte (checked by TestServerCopyMatchesAppCopy).
//
//go:embed data/delhi-ncr.pack.json
var packJSON []byte

// Route length bounds, matching the trips table CHECK constraint.
const (
	MinRouteStops = 2
	MaxRouteStops = 200
)

// ErrInvalidRoute is returned for any route that is not a real path through the network.
var ErrInvalidRoute = errors.New("invalid route")

type rawPack struct {
	Version string    `json:"version"`
	Lines   []rawLine `json:"lines"`
	// Stations is decoded only for its keys, to know every valid station id.
	Stations     map[string]json.RawMessage `json:"stations"`
	Interchanges []rawInterchange           `json:"interchanges"`
}

type rawLine struct {
	ID             string   `json:"id"`
	Stations       []string `json:"stations"`
	SegmentSeconds []int    `json:"segmentSeconds"`
	Engine         struct {
		TypicalGapSeconds int `json:"typicalGapSeconds"`
	} `json:"engine"`
}

type rawInterchange struct {
	A           string `json:"a"`
	B           string `json:"b"`
	WalkSeconds int    `json:"walkSeconds"`
}

// Pack is the validated, read-only station graph. Safe for concurrent use.
type Pack struct {
	version string
	// edges[a][b] is the timetable seconds from station a to its neighbour b: the ride time on
	// a line, or at an interchange the walk plus the average wait for the next train. This
	// matches the app's route.service.ts so both sides agree on trip duration.
	edges map[string]map[string]int
}

// Load parses the embedded pack. It fails if the file is malformed, which would be a build bug.
func Load() (*Pack, error) {
	return parse(packJSON)
}

func parse(data []byte) (*Pack, error) {
	var raw rawPack
	if err := json.Unmarshal(data, &raw); err != nil {
		return nil, fmt.Errorf("decode city pack: %w", err)
	}
	if raw.Version == "" || len(raw.Lines) == 0 {
		return nil, errors.New("city pack has no version or no lines")
	}
	p := &Pack{version: raw.Version, edges: map[string]map[string]int{}}
	for id := range raw.Stations {
		p.edges[id] = map[string]int{}
	}
	lineOf := map[string]rawLine{}
	for _, line := range raw.Lines {
		if len(line.SegmentSeconds) != len(line.Stations)-1 {
			return nil, fmt.Errorf("line %s: %d segments for %d stations",
				line.ID, len(line.SegmentSeconds), len(line.Stations))
		}
		for i, id := range line.Stations {
			if _, ok := p.edges[id]; !ok {
				return nil, fmt.Errorf("line %s: unknown station %s", line.ID, id)
			}
			lineOf[id] = line
			if i > 0 {
				prev := line.Stations[i-1]
				p.edges[prev][id] = line.SegmentSeconds[i-1]
				p.edges[id][prev] = line.SegmentSeconds[i-1]
			}
		}
	}
	for _, ic := range raw.Interchanges {
		to, ok := lineOf[ic.B]
		if _, fromOK := p.edges[ic.A]; !fromOK || !ok {
			return nil, fmt.Errorf("interchange %s -> %s: unknown station", ic.A, ic.B)
		}
		p.edges[ic.A][ic.B] = ic.WalkSeconds + averageWaitSeconds(to)
	}
	return p, nil
}

// averageWaitSeconds is half the next line's typical gap between trains (rounded like the
// app's Math.round).
func averageWaitSeconds(line rawLine) int {
	return (line.Engine.TypicalGapSeconds + 1) / 2
}

// Version is the pack version id; the app sends the version it planned with.
func (p *Pack) Version() string { return p.version }

// RouteElapsed checks that route is a real path (2 to 200 stops, every step a line neighbour
// or an interchange) and returns, for each stop, the timetable seconds from the first stop.
// The last value is the trip's duration.
func (p *Pack) RouteElapsed(route []string) ([]int, error) {
	if len(route) < MinRouteStops || len(route) > MaxRouteStops {
		return nil, fmt.Errorf("%w: %d stops", ErrInvalidRoute, len(route))
	}
	elapsed := make([]int, len(route))
	for i, id := range route {
		if _, ok := p.edges[id]; !ok {
			return nil, fmt.Errorf("%w: unknown station at %d", ErrInvalidRoute, i)
		}
		if i == 0 {
			continue
		}
		seconds, ok := p.edges[route[i-1]][id]
		if !ok {
			return nil, fmt.Errorf("%w: stops %d and %d are not connected", ErrInvalidRoute, i-1, i)
		}
		elapsed[i] = elapsed[i-1] + seconds
	}
	return elapsed, nil
}

// JSON is the embedded pack file itself. It is public data (the same file ships in the app);
// the trip viewer page uses it for station names and line colours.
func JSON() []byte { return packJSON }
