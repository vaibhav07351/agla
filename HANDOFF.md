# Agla handoff

The shared status board for everyone working on Agla (Vaibhav, Vimal, and any Claude session).
**Read this first when you start. Update it before you stop.** Newest log entry goes on top.

## Right now

| | |
|---|---|
| Current step | Step 1 merged to `main` (PR #1). Step 3a on `vaibhav/trips-api` (PR to open). Step 3b done on `vaibhav/share-app` (built on 3a). Next: deploy decision, ride recordings, step 2 |
| Last green build | 2026-12-02: frontend tsc, lint, format, 135 tests, audit:deps; backend gofmt, vet, all tests, viewer node tests (13), govulncheck clean (pgrepo tests need Postgres: CI only) |
| Blocked on | Ride test data (needed before calibrating Step 2 Kotlin engine) |

## Who is doing what

| Task | Owner | Status | Notes |
|---|---|---|---|
| City pack builder + Delhi NCR pack (step 1a) | Vimal | done (`vimal/city-pack`) | 19 lines, 335 stations, 90 directed interchanges; Zod schema + validator; octilinear `0/45/90` layout |
| Line map screen + route planning + timetable alarm (step 1b) | Vimal | done (`vimal/city-pack`) | SVG octilinear map with 2D label collision filter, EN/HI search, Dijkstra router, trip machine, timetable alarm |
| GPS auto-boarding & live surface tracking (`features/location/`) | Vimal | done (`vimal/city-pack`) | `expo-location` + Web geolocation adapter, pre-prompt explainer, `LIVE (GPS)` vs `ESTIMATED` fallback |
| App icons/splash + local Android release APK | Vimal | done (`vimal/city-pack`) | `frontend/assets/` generated; `app-release.apk` (`arm64-v8a`, `armeabi-v7a`) built & manifest security verified |
| Trips sharing API (step 3a) | Vaibhav | done (`vaibhav/trips-api`) | POST/PUT/DELETE/GET view, hashed tokens, seq ordering, expiry, purge; LLD in architecture.md section 6 |
| Share from the app + viewer page (step 3b) | Vaibhav | done (`vaibhav/share-app`) | `features/share`, `backend/internal/viewer`; LLD in architecture.md section 6 |
| Station engine (step 2) | Vimal (proposed) | not started | Needs the Android toolchain and ride recordings |
| Ride test recordings (Sensor Logger + Network Cell Info Lite) | Vaibhav | not started | Raw recordings are personal location data: do not commit them (CONTRIBUTING.md) |
| EAS Update signing key | Vaibhav | not started | Only the owner holds the private key |
| Hosting decision | Vaibhav | open | Recommended: its own VM, shared with no other app |

## Open decisions

Record the outcome in docs/decisions.md once decided.

1. Hosting for the share API (separate VM recommended).
2. Pack format sign-off between 1a and 1b (implemented on `vimal/city-pack`, pending PR review).

## Waiting on someone

- Nothing yet.

## Session log

Format: date, who, what changed, what is next. Keep entries short; link files instead of pasting.

### 2026-12-02, Vaibhav (with Claude): step 3b share from the app + viewer page
- Done: app `features/share` (repository with zod, `StatusPublisher`: seq, newest-only outbox,
  3.1 s spacing, backoff retry, 409 drop, 404 stop; `share.service` with `nextShareStep`;
  `useShare` in HomeScreen; `ShareControls` in TripSheet via a `tripSlot` prop), install id
  (`shared/storage/install-id.ts`, sent as `X-Install-Id`), one-time privacy notice, EN/HI
  strings. Server: `internal/viewer` (page at `/t/{token}`, assets, `robots.txt`, strict CSP,
  self-hosted Baloo 2 + Hind), `/v1/view` now returns `elapsedSeconds`, `citypack.RouteElapsed`
  replaces `RouteSeconds`, 10/hour per-install creation limit. CI runs `node --test
  internal/viewer/`. PRODUCT.md and `.impeccable/config.json` added (design tool context).
- Checked: all frontend and backend checks above. Viewer page looked at with fake trips at
  390 px and 1440 px, EN and HI, light and dark, live, underground estimate, line change,
  alarm, arrived, ended. App share flow at phone width in EN and HI against a local fake API:
  POST (14 stops, alarm 12, install id), PUT seq 1, DELETE on End trip; 0 console errors.
- Not verified: against the real Go server + Postgres (needs a deployed or local DB), the
  Android share sheet on a real phone (dev build), and Hindi time format ("7:01 pm") wording.
- Decision to confirm with Vimal: the viewer shows a stop list, not the schematic map
  (docs/decisions.md 2026-12-02).
- Next: hosting decision and deploy (Caddy, compose, backups); ride recordings for step 2.

### 2026-12-01, Vaibhav (with Claude): step 3a trips sharing API
- Done: `backend/internal/citypack` (embedded pack copy, route path check + duration; builder now
  writes both copies, a test fails if they differ), `backend/internal/trips` (model, tokens,
  service, handler, pgrepo, 5 s view cache, hourly purge), routes and rate limits in
  `internal/app/router.go`, purge started and awaited in `cmd/api/main.go`, CI Postgres service
  for the repository tests. Status limit keyed by trip + token so a leaked trip id cannot starve
  the rider. Docs: architecture.md section 6 LLD, security.md 3.1/3.5, decisions, roadmap.
- Checked: gofmt, vet, all backend tests, govulncheck. Not verified locally: pgrepo against real
  Postgres (runs in CI) and gosec (local run crashes on the Go 1.27 toolchain; CI runs it).
- Next: step 3b, app side (`features/share`: create, publish status with seq, end; install id)
  and the viewer page at `/t/{token}` with strict CSP.

### 2026-12-01, Vaibhav (with Claude): step 1 should-fix items from the PR #1 review
- Done: timetable adds the average platform wait (half the next line's headway) at each change
  (`route.service.ts`, routing unchanged); screen kept on during a trip plus an in-trip "keep Agla
  open" hint (the step 1 alarm is an in-app timer); `LineMap.tsx` split into `StationNode`,
  `MapControls` and `utils/label-layout.ts` (grid-bucketed, O(n), tested equal to the old
  all-pairs result); `HomeScreen.tsx` split into `home/hooks/use-journey-selection.ts` and
  `use-locate-origin.ts`, trip map view now `tripMapView()` exposed by `useTrip`; map pan
  re-clamped after pinch-out and button zoom-out; `mapMutedLine` palette token replaces a
  hardcoded grey; Hindi names use 0-9 digits everywhere and `validate.mjs` now rejects
  non-Devanagari names and Devanagari digits; roadmap marks segment seconds as estimated.
- Checked: tsc, lint, format, 115 tests (19 suites), audit gate; web at 390 px (Rajiv Chowk ->
  Pari Chowk, 86 min, alarm Knowledge Park II; active trip view), 0 console errors.
- Correction to the entry below: `docs-local/plans/step-2-station-engine/` is not in the repo.
  Local plan folders are not shared; an agreed LLD goes in the PR description or
  `docs/architecture.md` (CONTRIBUTING.md). Next: step 3a trips API (Vaibhav); step 2 suits
  Vimal's Android setup.
- Still open: segment seconds need real data (GTFS or timed rides); "One stop early" alarm text
  must follow the lead-stops setting once a settings screen lets riders pick 2; Modipuram Depot
  (Meerut Metro) to verify against the operator list; `AlarmOverlay` uses RN `Vibration`
  directly (looping alarm pattern, not a haptic): record as an accepted exception or wrap it.

### 2026-12-01, Vaibhav (with Claude): review of PR #1 (`vimal/city-pack`) and bug fixes on top
- Checked: tsc, lint, format, 108 tests (18 suites), audit gate, backend vet + tests all green;
  city pack builder reproduces `delhi-ncr.pack.json` byte for byte; web check at 390 px in EN and HI
  (Kashmere Gate -> Hauz Khas: 13 stops, alarm at Green Park, 0 console errors).
- Fixed: alarm rang on the alighting platform when a route ends with a walking interchange
  (`computeAlarmStopIndex` now counts train rides only); "I'm awake" ended the trip one stop
  early (ack now returns to `active` with `alarmFired`, trip ends on reaching the last stop, alarm
  never rings twice); timetable alarm scheduled from an effect, not inside state updaters; GPS
  watch start failure now caught and logged; native GPS read now times out; route errors shown
  via i18n keys (EN + HI); picking the destination first now plans once the origin is set (map
  tap and auto-locate); empty catches now log; builder fails loudly if prettier is missing;
  `docs/security.md` covers foreground-only location.
- Still open from the review (not done): segment seconds are a distance formula, not GTFS data
  (say "estimated" or source real times); transfer wait time not added to the timetable;
  `HomeScreen.tsx` (~430 lines) and `LineMap.tsx` (478) over the ~300-line UI limit; label
  collision is O(n^2) on zoom; `location-match.service.ts` arguably belongs in `location/`;
  timetable alarm is a JS timer (foreground only) until step 2; `docs-local/plans/...` referenced
  below is not in the repo; Hindi digits mixed (Devanagari vs Western); Modipuram Depot missing.
- Decisions needed together: accept `expo-location` + GPS scope into step 1 (added without prior
  agreement); co-sign the two 2026-12-01 rows in `docs/decisions.md`.

### 2026-12-01, Vimal: octilinear map, GPS auto-location, and local Android release APK
- Done: Upgraded `layout.mjs` to a `0/45/90` octilinear NCR transit grid and added 2D label collision
  filtering + auto-framing in `LineMap.tsx` / `map-geometry.ts`. Added `features/location/`
  (`expo-location` + Web `navigator.geolocation` adapter, EN/HI `LocationPermissionSheet`,
  `location-match.service.ts` nearest-station & monotonic forward route matching, and `LIVE (GPS)`
  vs `ESTIMATED` fallback in `trip.machine.ts` / `use-trip.ts` / `TripSheet.tsx`). Generated
  `frontend/assets/` icons/splash, installed local Android SDK tools, and built `app-release.apk`
  (`arm64-v8a`, `armeabi-v7a`) verifying `network_security_config.xml` and `allowBackup="false"`.
- Verified: `tsc`, `eslint`, `prettier`, 100 Jest tests (18 suites), `audit:deps` passed; web UI
  verified at `http://localhost:8083` (`0` console errors; live GPS spoofing not supported in built-in
  webview); `assembleRelease` succeeded (`BUILD SUCCESSFUL`).
- Next: Test `app-release.apk` on a physical Android phone, review & merge `vimal/city-pack`, plan
  faster dev-client / incremental APK build workflow, then begin Step 2 (`docs-local/plans/step-2-station-engine/`).
- Blockers: Ride test recordings needed before calibrating Step 2 Kotlin engine.

### 2026-11-30, Vimal: step 1a & 1b (city pack builder, map, Dijkstra router, timetable alarm)
- Done: Step 1a pack contract + Zod validator (`frontend/src/features/cities/`), Delhi NCR builder
  & validator (`frontend/scripts/build-cities/`, 19 lines, 335 stations across DMRC + 2025/2026
  extensions, Rapid Metro, Aqua Line, Namo Bharat, Meerut Metro). Step 1b map-first `HomeScreen`,
  SVG `LineMap`, EN/HI `StationSearchSheet`, Dijkstra `route.service.ts`, `trip.machine.ts`,
  `TripSheet`, `AlarmOverlay`, `scheduleTimetableAlarm`, EN/HI strings, and `TourTarget`s.
  All 94 frontend tests (16 suites), `tsc`, `eslint`, `prettier`, and `audit:deps` pass; web UI
  verified at `http://localhost:8083` in EN and HI.
- Next: PR review & merge of `vimal/city-pack`; then Step 2 (Kotlin station engine) once ride
  recordings are available.
- Blockers: Ride test recordings needed before Step 2.

### 2026-11-30, Vaibhav (with Claude): coding standards and enforced boundaries
- Done: `docs/engineering-standards.md` (design flow, SOLID-style principles with examples from our
  code, allowed patterns, layer import rules, coding style, feature LLD template). Boundaries now
  enforced: ESLint `no-restricted-imports` generated per feature (frontend/eslint.config.js) and
  `backend/internal/app/architecture_test.go`. Refactors to comply: update gate logic moved to
  `features/update/hooks/use-update-required.ts`; tour layout maths moved to `features/tour/utils/`.
- Next: step 1 starts with the 1a/1b pack-format LLD (template section 7).

### 2026-11-30, Vaibhav (with Claude): repo made self-contained for a second contributor
- Done: handoff set (this file, CONTRIBUTING.md, docs/roadmap.md, docs/decisions.md, PR template,
  README). Removed every reference to tools and projects outside this repo from docs, CLAUDE.md
  and code comments; replaced the copied game-specific date helper with trip helpers
  (`shared/utils/datetime.ts`: clock time, minutes left, duration).
- Next: push to a private GitHub repo, invite Vimal, protect `main`; then step 1.

### 2026-11-30, Vaibhav (with Claude)
- Done: step 0 (day zero). Architecture, security and lessons docs; CI with security gates; app
  foundation (screen wrapper, confirm/toast hosts, theme, i18n EN/HI,
  welcome story and tours, forced-update gate, API client with schema validation, secure token
  storage, incoming-link guard); Go API foundation (httpx, config, db, security headers,
  `/healthz`, `/v1/config`, trips migration).
- Security findings fixed on day one: Go 1.27.0 stdlib advisories (now requires 1.27.4);
  expo-router transitive advisory accepted with a control and an expiry
  (frontend/security/audit-allowlist.json).
- Not verified yet: anything native (first Android dev build is step 2).
- Next: step 1. Vimal onboarding via CONTRIBUTING.md.
