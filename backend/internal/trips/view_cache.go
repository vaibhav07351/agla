package trips

import (
	"encoding/hex"
	"sync"
	"time"
)

const (
	// viewCacheTTL bounds how stale a viewer's answer can be; viewers poll every 10 s.
	viewCacheTTL = 5 * time.Second
	// viewCacheMaxEntries bounds memory (one entry per watched trip, about 1 KB each).
	viewCacheMaxEntries = 50_000
)

type cachedView struct {
	view     View
	storedAt time.Time
}

// viewCache keeps recent viewer answers keyed by view-token hash, so many people polling the
// same link cost one database read per TTL (docs/architecture.md section 6, hot path).
type viewCache struct {
	mu      sync.Mutex
	entries map[string]cachedView
}

func newViewCache() *viewCache {
	return &viewCache{entries: map[string]cachedView{}}
}

// get returns a cached view that is still fresh and whose trip is still live at now.
func (c *viewCache) get(viewHash []byte, now time.Time) (View, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	key := hex.EncodeToString(viewHash)
	e, ok := c.entries[key]
	if !ok {
		return View{}, false
	}
	if now.Sub(e.storedAt) >= viewCacheTTL || !now.Before(e.view.ExpiresAt) {
		delete(c.entries, key)
		return View{}, false
	}
	return e.view, true
}

func (c *viewCache) put(viewHash []byte, v View, now time.Time) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if len(c.entries) >= viewCacheMaxEntries {
		for k, e := range c.entries {
			if now.Sub(e.storedAt) >= viewCacheTTL {
				delete(c.entries, k)
			}
		}
		if len(c.entries) >= viewCacheMaxEntries {
			return // still full of fresh entries: serve from the database instead
		}
	}
	c.entries[hex.EncodeToString(viewHash)] = cachedView{view: v, storedAt: now}
}

// forget drops a trip's entry at once, so ending a share takes effect immediately.
func (c *viewCache) forget(viewHash []byte) {
	c.mu.Lock()
	defer c.mu.Unlock()
	delete(c.entries, hex.EncodeToString(viewHash))
}
