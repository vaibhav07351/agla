package citypack

import (
	"bytes"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"testing"
)

func mustLoad(t *testing.T) *Pack {
	t.Helper()
	p, err := Load()
	if err != nil {
		t.Fatalf("load: %v", err)
	}
	return p
}

// The server must validate against exactly what the app plans with.
func TestServerCopyMatchesAppCopy(t *testing.T) {
	appCopy, err := os.ReadFile(filepath.Join("..", "..", "..", "frontend", "src", "features",
		"cities", "data", "delhi-ncr.pack.json"))
	if err != nil {
		t.Fatalf("read app copy: %v", err)
	}
	if !bytes.Equal(appCopy, packJSON) {
		t.Fatal("backend pack differs from the app pack: run `node scripts/build-cities/build.mjs` in frontend/")
	}
}

// yellowRoute returns the Yellow Line stops from `from` to `to` in travel order.
func yellowRoute(t *testing.T, from, to string) []string {
	t.Helper()
	// Order taken from the pack itself, so the test follows any data correction.
	var raw rawPack
	if err := json.Unmarshal(packJSON, &raw); err != nil {
		t.Fatal(err)
	}
	for _, line := range raw.Lines {
		if line.ID != "dmrc-yellow" {
			continue
		}
		start, end := -1, -1
		for i, id := range line.Stations {
			if id == from {
				start = i
			}
			if id == to {
				end = i
			}
		}
		if start < 0 || end < start {
			t.Fatalf("stations not found in order: %s, %s", from, to)
		}
		return append([]string(nil), line.Stations[start:end+1]...)
	}
	t.Fatal("yellow line missing")
	return nil
}

func TestWorkedExampleIsAValid13StopRoute(t *testing.T) {
	p := mustLoad(t)
	route := yellowRoute(t, "dmrc-yellow:kashmere-gate", "dmrc-yellow:hauz-khas")
	if len(route) != 14 {
		t.Fatalf("stops = %d, want 14 (13 rides)", len(route))
	}
	elapsed, err := p.RouteElapsed(route)
	if err != nil {
		t.Fatalf("route rejected: %v", err)
	}
	if len(elapsed) != len(route) || elapsed[0] != 0 {
		t.Fatalf("elapsed = %v, want one value per stop starting at 0", elapsed)
	}
	for i := 1; i < len(elapsed); i++ {
		if elapsed[i] <= elapsed[i-1] {
			t.Fatalf("elapsed not increasing at %d: %v", i, elapsed)
		}
	}
	seconds := elapsed[len(elapsed)-1]
	// About half an hour of riding, like the app's "Arrive 9:28" for a 9:02 start.
	if seconds < 20*60 || seconds > 40*60 {
		t.Fatalf("seconds = %d, want roughly 20 to 40 minutes", seconds)
	}
	if p.Version() == "" {
		t.Fatal("empty version")
	}
}

func TestInterchangeAddsWalkAndAverageWait(t *testing.T) {
	p := mustLoad(t)
	// Yellow Rajiv Chowk -> walk -> Blue Rajiv Chowk -> one ride to Barakhambha Road.
	route := []string{"dmrc-yellow:rajiv-chowk", "dmrc-blue:rajiv-chowk", "dmrc-blue:barakhambha-road"}
	elapsed, err := p.RouteElapsed(route)
	if err != nil {
		t.Fatalf("route rejected: %v", err)
	}
	seconds := elapsed[2]
	transfer := p.edges["dmrc-yellow:rajiv-chowk"]["dmrc-blue:rajiv-chowk"]
	ride := p.edges["dmrc-blue:rajiv-chowk"]["dmrc-blue:barakhambha-road"]
	if transfer == 0 || ride == 0 || seconds != transfer+ride {
		t.Fatalf("seconds = %d, transfer = %d, ride = %d", seconds, transfer, ride)
	}
}

func TestRejectsRoutesThatAreNotRealPaths(t *testing.T) {
	p := mustLoad(t)
	long := make([]string, MaxRouteStops+1)
	for i := range long {
		long[i] = "dmrc-yellow:kashmere-gate"
	}
	cases := map[string][]string{
		"one stop":          {"dmrc-yellow:kashmere-gate"},
		"unknown station":   {"dmrc-yellow:kashmere-gate", "dmrc-yellow:atlantis"},
		"skips a station":   {"dmrc-yellow:kashmere-gate", "dmrc-yellow:hauz-khas"},
		"same stop twice":   {"dmrc-yellow:kashmere-gate", "dmrc-yellow:kashmere-gate"},
		"too long":          long,
		"empty":             {},
		"injection in id":   {"dmrc-yellow:kashmere-gate", "x'; DROP TABLE trips;--"},
		"walk to wrong hub": {"dmrc-yellow:kashmere-gate", "dmrc-blue:rajiv-chowk"},
	}
	for name, route := range cases {
		if _, err := p.RouteElapsed(route); !errors.Is(err, ErrInvalidRoute) {
			t.Errorf("%s: err = %v, want ErrInvalidRoute", name, err)
		}
	}
}

func TestParseRejectsMalformedPacks(t *testing.T) {
	cases := map[string]string{
		"not json":          `{`,
		"no lines":          `{"version":"v1","lines":[],"stations":{},"interchanges":[]}`,
		"segment mismatch":  `{"version":"v1","lines":[{"id":"l","stations":["a","b"],"segmentSeconds":[]}],"stations":{"a":{},"b":{}},"interchanges":[]}`,
		"unknown on line":   `{"version":"v1","lines":[{"id":"l","stations":["a","z"],"segmentSeconds":[60]}],"stations":{"a":{}},"interchanges":[]}`,
		"unknown in change": `{"version":"v1","lines":[{"id":"l","stations":["a","b"],"segmentSeconds":[60]}],"stations":{"a":{},"b":{}},"interchanges":[{"a":"a","b":"q","walkSeconds":60}]}`,
	}
	for name, data := range cases {
		if _, err := parse([]byte(data)); err == nil {
			t.Errorf("%s: parsed without error", name)
		}
	}
}

func TestJSONIsTheEmbeddedPack(t *testing.T) {
	if _, err := parse(JSON()); err != nil {
		t.Fatalf("JSON() is not a valid pack: %v", err)
	}
}
