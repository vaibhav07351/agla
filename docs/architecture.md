# Agla - system design and low-level design (LLD)

Status: v1 design, 2026-11-30. Scope: Android app + share backend for Delhi NCR rail
(DMRC incl. Airport Express, Rapid Metro, Noida Aqua Line, Namo Bharat, Meerut Metro).
Security design lives in `docs/security.md`; every component below must meet it.
How to design and code within this structure: `docs/engineering-standards.md`.

## 1. Requirements that shape the design

| Need | Target |
|---|---|
| Works with no signal | Station estimate, alarm and map work fully offline. Only sharing needs network. |
| Alarm must never be silently missed | Two independent paths: sensor engine alarm + timetable backup alarm. |
| Battery | Under 5% per hour of active trip on a mid-range phone. |
| Viewer freshness | Within 15 s of the rider's last online update. |
| Privacy | Station-level only; no accounts; trip data deleted 24 h after a trip ends. |
| Scale (v1 target) | 10,000 concurrent shared trips, 50,000 viewers, on one small VM. |
| Backend down | Rider sees no difference except "sharing paused". |

## 2. System design (components)

```
 Android phone                                              Server (one VM, Docker)
 +-------------------------------------------+              +--------------------------------+
 | Expo app (TypeScript)                     |   HTTPS      | Caddy (TLS 1.2+, HSTS, headers)|
 |  screens -> hooks -> services -> repos    |------------->|   |                            |
 |        |                     ^            |   (share +   |   v                            |
 |        | start/stop trip     | events     |    config)   | Go API                         |
 |        v                     |            |              |   trips | appconfig | viewer   |
 | Kotlin station-engine (foreground service)|------------->|   citypack (embedded, read-only)|
 |  sensors | cell | GPS -> tracker -> alarm |  status PUT  |   |                            |
 +-------------------------------------------+              |   v                            |
        ^ OTA (signed)                                       | PostgreSQL (private network)  |
 EAS Update  ------------------------------------------      +--------------------------------+
                                                                    ^
 Viewer (Meera's browser) --- HTTPS GET /t/{viewToken} -------------+  (static page + JSON poll)
```

- **On-device first.** The station engine, timetable, map and alarm never depend on the server.
- **Server is a dumb, strict relay** for shared trips: it stores the latest status per trip, validates
  every field against its own copy of the city pack, and serves it to viewers.
- **City pack** (lines, stations, seconds between stations, interchanges) is one JSON file built by
  `scripts/build-cities`, bundled in the app and embedded in the Go binary. Same version id both sides.

## 3. Key flows

**Start trip and share**
1. App: rider picks destination on the map -> `TripService.plan()` finds the route over the station graph.
2. App -> engine: `startTrip(plan)` starts the foreground service; backup alarm is scheduled.
3. App -> API: `POST /v1/trips` with `{packVersion, route: [stationIds], alarmAt, displayName?}`.
4. API returns `{tripId, writeToken, viewUrl}`. `writeToken` goes to SecureStore and to the engine.
5. App opens the share sheet with `viewUrl` (contains only the view token).

**Status update (online or catching up after a tunnel)**
1. Engine emits `StationEstimate{index, confidence, source, at}`.
2. Engine's `StatusPublisher` sends `PUT /v1/trips/{tripId}/status` with `{seq, stationIndex, state, confidence, at}`.
   Offline: keeps only the newest pending update and sends it when the network returns.
3. API accepts only if `seq` > stored `seq` (safe retries, no reordering) and the token hash matches.

**Viewer**
1. Browser loads `/t/{viewToken}` (static HTML + JS, strict CSP).
2. Page polls `GET /v1/view/{viewToken}` every 10 s with `If-None-Match`; 304 when unchanged.
3. Between updates the page estimates progress from the route's expected seconds and shows
   "Estimated. Last confirmed <time> at <station>".

**Alarm**: engine tracker reaches `alarmAt` index -> full-screen alarm. Backup: exact alarm at the
timetable time for `alarmAt`, pushed later whenever the tracker reports a delay. Whichever fires first
wins; the other is cancelled.

## 4. Low-level design: app (`frontend/`)

Layering: **screens -> feature hooks -> services -> repositories/adapters -> SDK/native**.
Routes in `src/app/` are thin. A feature talks to another only through its public service.

```
frontend/src/
  app/                       Expo Router routes (thin)
  features/
    cities/   types.ts (CityPack, Line, Station, Interchange) | city.repository.ts (load + Zod-validate pack)
              | route.service.ts (Dijkstra over station graph: weight = seconds + transfer penalty;
                timetable adds walk + half the next line's headway at each change)
              | location-match.service.ts (nearest station & monotonic forward GPS matching)
    map/      components/LineMap.tsx (react-native-svg, octilinear schematic coords) | StationNode.tsx
              | MapControls.tsx | utils/label-layout.ts (label collision, grid bucketed, O(n)) | hooks
    home/     screens/HomeScreen.tsx | hooks/use-journey-selection.ts (origin/destination picks, plans
              when both are known) | hooks/use-locate-origin.ts (GPS origin, auto-locate on open)
    location/ adapters/location.adapter.ts (Web geolocation + expo-location) | location.service.ts | LocationPermissionSheet.tsx
    trip/     trip.machine.ts (idle -> planned -> active -> alarming -> active (acknowledged) -> arrived
              | cancelled) | trip.service.ts (alarm stop, timetable estimate, map view) | hooks/useTrip.ts | screens/
    engine/   engine.adapter.ts (typed wrapper over the native module; the only importer of it) | types.ts
    alarm/    alarm-settings.service.ts (lead stops, sound/vibrate/earphones)
    share/    share.service.ts | share.repository.ts (API client) | hooks
    settings/ language, theme (light default), OEM battery setup guide
    update/   forced-update gate + OTA
    tour/     welcome story + spotlight tours
  shared/     api/ (fetch with timeout, typed errors, idempotent retry) | i18n/ (typed en/hi dictionary)
              | storage/ (SecureStore for tokens, AsyncStorage for prefs) | logging/ | errors/ | ui/ (Screen,
              PinnedFooter, TextField, confirmAction) | theme/
  modules/station-engine/    Kotlin Expo module (below)
```

**Trip state machine** (pure TypeScript, unit tested): every transition is an explicit event
(`plan`, `start`, `estimate`, `alarm`, `ack`, `arrive`, `cancel`); invalid transitions throw a typed error.

## 5. Low-level design: station engine (Kotlin)

Pure Kotlin core (no Android imports, JVM unit tests with recorded rides) + thin Android shell.

| Class | Responsibility | Depends on (interfaces) |
|---|---|---|
| `StopDetector` | Accelerometer + magnetometer windows -> `Moving` / `Stopped(duration)` events | none (pure) |
| `PositionTracker` | Combines stop events, expected seconds per segment, cell matches, GPS fixes -> `StationEstimate` | `Clock` |
| `LineParams` | Per-line tuning (dwell, max speed, typical gap); Namo Bharat differs from DMRC | data |
| `AlarmPolicy` | Decides when to ring and when to move the backup alarm | `Clock` |
| `EngineService` (Android) | Foreground service (type location), wires sources to core | `SensorSource`, `CellSource`, `LocationSource` |
| `AlarmController` (Android) | Full-screen notification, audio focus, vibration, exact backup alarm | `AlarmSink` |
| `StatusPublisher` (Android) | HTTPS PUT with timeout, seq numbers, newest-only offline queue | `StatusSink` |

All sources are interfaces so tests feed recorded CSV rides into the core.

## 6. Low-level design: backend (`backend/`, Go)

```
backend/
  cmd/api/                   main: load config, start server, nothing else
  internal/platform/         config | db (pgx pool, migrations) | httpx (APIError, middleware:
                             request id, recover, access log w/o tokens, security headers, body limit,
                             timeouts, CORS allowlist, rate limit) | ratelimit
  internal/app/              router + wiring (dependency injection by constructors)
  internal/citypack/         embedded pack copy (written by the app's pack builder, test-checked
                             byte-identical), RouteSeconds: route is a real path + its duration
  internal/trips/            model.go | service.go | handler.go | pgrepo.go | tokens.go |
                             view_cache.go | purge.go | *_test.go
  internal/appconfig/        GET /v1/config (minVersion, critical update flag)
  internal/viewer/           static viewer page + assets
  internal/platform/db/migrations/
```

**API (v1)**

| Method + path | Auth | Body / result |
|---|---|---|
| `POST /v1/trips` | none (30/hour per IP; per install id once the app sends one) | `{packVersion, route[], alarmAt, displayName?}` -> `201 {tripId, writeToken, viewUrl, expiresAt}`; `400` bad route or field; `422 pack_outdated` |
| `PUT /v1/trips/{tripId}/status` | `Authorization: Bearer <writeToken>` | `{seq, stationIndex, state, confidence, at}` -> `204`; `409 stale_seq`; `429` over 1 per 3 s per trip+token; `401` no token |
| `DELETE /v1/trips/{tripId}` | write token | ends sharing now -> `204` (repeat is a no-op) |
| `GET /v1/view/{viewToken}` | the token is the capability | `200 {packVersion, route, alarmAt, displayName, status | null, startedAt, expiresAt}` with ETag; `304` when unchanged; `404` unknown, expired or ended |

For every trip endpoint, a malformed id, an unknown trip and a wrong token all answer the same
`404`, so nobody can probe which trips exist.
| `GET /v1/config` | none | `{minVersion, criticalUpdate}` |

**Data model (PostgreSQL)**

```
trips(
  id uuid primary key,
  write_token_hash bytea not null,          -- SHA-256 of a 256-bit random token
  view_token_hash  bytea not null unique,   -- SHA-256 of a 256-bit random token
  pack_version text not null,
  route text[] not null,                    -- station ids, validated against citypack
  alarm_at smallint not null,
  display_name text,                        -- optional, max 30 chars, plain text
  last_seq int not null default 0,
  last_station smallint, last_state text, last_confidence smallint, last_at timestamptz,
  created_at timestamptz not null, expires_at timestamptz not null, ended_at timestamptz
)
index on expires_at   -- hourly purge job deletes rows 24 h after expiry
```

Hot path: `GET /v1/view` reads through a small in-memory cache keyed by view-token hash (TTL 5 s) so
50,000 viewers polling every 10 s stay off the database.

**Trips LLD (step 3a, agreed 2026-12-01)**
- State: `state` is `riding | alarm | arrived`; `seq` (1 to 2^31-1) orders updates. The service
  rejects `seq <= stored` with 409; `pgrepo` re-checks `last_seq < $seq AND ended_at IS NULL AND
  expires_at > now` in the same UPDATE, so racing retries cannot both win.
- Expiry: created + timetable seconds (from citypack, incl. half-headway waits) + 30 min, capped
  at 3 h. `arrived` moves expiry to now + 15 min. `DELETE` sets `ended_at`; the viewer cache entry
  is dropped at once. Purge (hourly, at start too) deletes rows 24 h after expiry or end.
- Validation: unknown JSON fields rejected (so server-owned fields like `lastSeq` cannot be sent);
  route must be a real path in the pack; `alarmAt` and `stationIndex` inside the route;
  `confidence` 0 to 100; `at` between trip start - 1 min and now + 1 min; `displayName` letters
  (any script, with marks) and spaces, max 30.
- Layers: handler (decode/encode) -> `trips.Service` (rules, depends on `Repository` and
  `RouteChecker` interfaces) -> `PgRepository` (pgx, parameterised). `internal/app` wires
  `citypack.Pack` as the RouteChecker and runs `trips.RunPurge` until shutdown.
- Tests: service rules with an in-memory repository; HTTP wiring and limits in
  `internal/app/trips_routes_test.go`; `pgrepo` against real Postgres in CI
  (`AGLA_TEST_DATABASE_URL`, skipped when unset).

## 7. Failure modes

| Failure | Behaviour |
|---|---|
| Android kills the engine | Backup exact alarm still rings; on next app open the user sees the OEM setup guide. |
| No signal for the whole trip | Rider unaffected; viewer shows the estimate and "last confirmed". |
| API 5xx or timeout | Publisher keeps the newest update and retries with backoff (max every 30 s). |
| Duplicate or out-of-order updates | Rejected by `seq`; safe to retry. |
| City pack mismatch (old app) | API returns `422 pack_outdated`; app keeps working offline, OTA brings the new pack. |
| Database down | Viewer gets a friendly "updates paused"; rider unaffected. |

## 8. Decisions

- Engine in Kotlin, not JS: it must keep running while the app is backgrounded.
- Capability tokens instead of accounts in v1: nothing to log in to, nothing to leak but a link
  that expires; tokens are stored hashed.
- In-house typed i18n dictionary (two languages) instead of a new library.
- Viewer uses the schematic line map; a street map needs map tiles (v2).
