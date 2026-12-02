# Agla v1 roadmap

What v1 is: a map-first Android app for Delhi NCR rail (DMRC lines incl. Airport Express and the
2025-26 extensions, Rapid Metro Gurugram, Noida Aqua Line, Namo Bharat, Meerut Metro) that knows
your station even underground with no signal, wakes you one stop early, and lets the person
waiting follow your trip on a web link. English and Hindi. Free, no accounts.

The worked example used everywhere: Riya, Yellow Line, Kashmere Gate 9:02 to Hauz Khas
(13 stops, all underground). Alarm at Green Park 9:26: "Wake up! Hauz Khas is next". Her sister
Meera follows a link that shows "Now: Rajiv Chowk, estimated" and "Leave home at 9:18".

Design: docs/architecture.md. Security: docs/security.md. Every step ends with: right layer and
module, security controls and CI scans, build, tests, phone-width check in English and Hindi.

## Step 0: day zero - DONE (2026-11-30)

- [x] Architecture, security and lessons docs
- [x] CI with security gates (gitleaks, gosec, govulncheck, npm audit gate, OSV, trivy)
- [x] App foundation (shared UI building blocks, theme, i18n, tours, update gate, API client)
- [x] API foundation (platform layer, security headers, config endpoint, trips migration)

## Step 1: city pack, line map, timetable alarm - DONE on branch vimal/city-pack (2026-11-30)

**1a. City pack builder** (`frontend/scripts/build-cities/`)
- [x] Pack format as TypeScript types + zod schema in `frontend/src/features/cities/` (agree with 1b first)
- [x] DMRC lines from static/OSM NCR data (`frontend/scripts/build-cities/data/delhi-ncr.source.json`)
- [x] Missing DMRC sections added: Magenta Janakpuri West-Krishna Park Ext (Jan 2025),
      Magenta Majlis Park-Deepali Chowk and Pink Majlis Park-Maujpur (Mar 2026)
- [x] Rapid Metro, Noida Aqua Line, Namo Bharat, Meerut Metro included
- [x] Station names in English and Hindi; interchanges marked same-ticket or separate-ticket
- [x] Seconds between stations per segment; per-line engine settings (Namo Bharat differs).
      **Estimated**, not measured: `segments.mjs` derives them from distance, line top speed and
      dwell. Replace with official GTFS stop times or timed rides before step 2 calibration.
- [x] Schematic map coordinates precomputed by the builder
- [x] Validation script: every line connected, no duplicate ids, every interchange both ways
- Confirmed pack shape: `{ version, lines: [{ id, operator, name: {en, hi}, color, stations: [stationId], segmentSeconds: [n], engine }], stations: { [id]: { name: {en, hi}, lat, lon, map: {x, y}, underground? } }, interchanges: [{ a, b, walkSeconds, sameTicket }] }`

**1b. Map, route, timetable alarm** (`frontend/src/features/{map,trip,cities,alarm}`)
- [x] Load and validate the pack at start-up (fail safe with an error screen, never a crash)
- [x] Line map screen (map-first home): tap a station to choose the destination; search in EN/HI
- [x] Route planning (Dijkstra: seconds + transfer penalty), including separate-ticket changes
- [x] Trip sheet: "To Hauz Khas, Arrive 9:28, 13 stops"; alarm one stop early
- [x] Timetable-only alarm (backup path of the real alarm); full engine comes in step 2
- [x] Tours wired to the real targets (home.map, home.search, home.lang)
- [x] GPS auto-boarding & live surface tracking (`features/location/` with `expo-location` + Web geolocation; underground fallback to timetable)

## Step 2: station engine (Kotlin) - needs the ride test data

- [ ] Pure Kotlin core: StopDetector, PositionTracker, AlarmPolicy, unit tests from recorded rides
- [ ] Android shell: foreground service (location type), sensors, tower ids, GPS, battery-friendly batching
- [ ] Full-screen alarm over other apps and in earphones; exact backup alarm
- [ ] OEM battery setup guide (Xiaomi, Vivo, Oppo, Realme, Samsung)
- [ ] First Android dev build: verify network security config, no backups, permissions flow *(network security config + `allowBackup="false"` + `expo-location` pre-prompt verified on local release APK `app-release.apk`; Kotlin engine dev build remains)*

## Step 3: sharing and the web viewer

- [x] trips module (model, service, handler, pgrepo) with hashed 256-bit tokens, seq ordering, expiry
      (step 3a, 2026-12-01; pgrepo tests run in CI against Postgres)
- [x] IDOR, stale-seq, oversized-body, expired-trip tests
- [x] App side (step 3b, 2026-12-02): share service + publisher in `features/share`, install id for
      rate limits, one-time privacy notice, ends the link on cancel
- [x] Viewer page with strict CSP; estimates between updates; "Leave home at" nudge (step 3b,
      `backend/internal/viewer`, EN/HI, light default with a theme switch)
- [x] Purge job (24 h after expiry or end)
- [ ] OpenAPI file; ZAP scan in CI against staging
- [ ] Deploy: compose, Caddy, backups, hardening, rollback, smoke test

## Step 4: polish and release

- [ ] Critical OTA updates apply immediately; signed updates end to end
- [ ] Privacy notice before first share; Play Data safety form; store listing (EN/HI)
- [ ] MobSF scan of the release APK; testssl and headers check on the server
- [ ] Release build and internal testing track

## Later (v2)

Mumbai, Bengaluru, Hyderabad; iPhone; dial widget and smartwatch; simple "path" mode; exit and
coach tips; more languages; crowdsourced delay alerts; ONDC metro tickets; Play Integrity.
