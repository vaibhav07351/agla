# Agla handoff

The shared status board for everyone working on Agla (Vaibhav, Vimal, and any Claude session).
**Read this first when you start. Update it before you stop.** Newest log entry goes on top.

## Right now

| | |
|---|---|
| Current step | Step 1 complete on `vimal/city-pack` (pending PR review); Step 2 next (station engine) |
| Last green build | 2026-11-30: frontend tsc, lint, format, 94 tests (16 suites), audit:deps clean; backend vet, tests, govulncheck clean |
| Blocked on | Ride test data (needed before step 2) |

## Who is doing what

| Task | Owner | Status | Notes |
|---|---|---|---|
| City pack builder + Delhi NCR pack (step 1a) | Vimal | done (`vimal/city-pack`) | 19 lines, 335 stations, 90 directed interchanges; Zod schema + validator |
| Line map screen + route planning + timetable alarm (step 1b) | Vimal / Vaibhav | done (`vimal/city-pack`) | SVG schematic map, EN/HI search, Dijkstra router, trip machine, timetable alarm |
| Ride test recordings (Sensor Logger + Network Cell Info Lite) | Vaibhav | not started | Raw recordings are personal location data: do not commit them (CONTRIBUTING.md) |
| EAS Update signing key | Vaibhav | not started | Only the owner holds the private key |
| Hosting decision | Vaibhav | open | Recommended: its own VM, shared with no other app |

## Open decisions

Record the outcome in docs/decisions.md once decided.

1. Hosting for the share API (separate VM recommended).
2. Pack format sign-off between 1a and 1b (proposal in roadmap step 1a).

## Waiting on someone

- Nothing yet.

## Session log

Format: date, who, what changed, what is next. Keep entries short; link files instead of pasting.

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
