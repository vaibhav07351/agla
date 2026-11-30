# Production lessons built in

Problems that usually surface late in an Expo + Go app (after real users, store review or a security
review) are solved here from the first commit. Keep this list current: when we fix something that a
fresh project would also hit, add a row.
Status: done = in the code now; step N = lands in that build step (see docs/roadmap.md).

| Lesson | Where in Agla | Status |
|---|---|---|
| Shared `Screen`: safe areas, keyboard handling, keyboard-only bottom pad, web scroll fix | `frontend/src/shared/ui/Screen.tsx` | done |
| In-app confirm sheet instead of `Alert` (web-safe, queued, danger style) | `shared/utils/confirm.ts`, `shared/ui/ConfirmHost.tsx` | done |
| Toasts via `notify` (Alert is a no-op on web) | `shared/ui/notify.ts`, `ToastHost.tsx` | done |
| Safe back button for deep links with no history | `shared/ui/HeaderBack.tsx` | done |
| Load states: loading -> error + Retry, never a false "empty"; run-id guard | `shared/hooks/use-store-reload.ts`, `LoadGate.tsx` | done |
| Layout flags and scale for small phones; web phone-width shell | `shared/hooks/use-layout.ts`, `app/_layout.tsx`, `app/+html.tsx` | done |
| Theme: light by default, Light / Dark / System, AA contrast test over every palette | `theme/*` | done |
| Splash held until fonts, theme and language are loaded (no flash) | `app/_layout.tsx` | done |
| First-run welcome story + spotlight tours, replayable, screen-reader announcements | `features/tour/*` (Agla content, EN + HI) | done |
| Forced-update gate (`GET /v1/config` minVersion), offline never blocks | `features/update/*`, `backend/internal/app/router.go` | done |
| Silent EAS Update (fingerprint runtime, ON_LOAD, no wait) + signed updates | `frontend/app.config.js` | done (signing key: see HANDOFF.md) |
| Critical OTA update applies right away (`criticalUpdate` flag) | server flag done; app side | step 4 |
| `eas update` uses your local env: script pins the production values | `frontend/scripts/eas-update.mjs` | done (review values in step 4) |
| API client: timeout, ApiError vs NetworkError, transient statuses, safe error logging | `shared/api/client.ts` | done |
| Every API answer validated with zod before use | `shared/api/client.ts` (`apiRequest(path, schema)`) | done |
| Tokens in SecureStore only (web: memory only) | `shared/api/tokens.ts` | done |
| Logger + Sentry without personal data; no stray console calls (lint rule) | `shared/logging`, `shared/monitoring`, `eslint.config.js` | done |
| `.easignore` mirrors `.gitignore` (EAS ignores `.gitignore`) | repo root | done |
| Optional hardware features so Play does not hide the app | `plugins/with-optional-hardware-features.js` | done |
| Reanimated 4: no babel plugin (preset adds it) | `frontend/babel.config.js` | done |
| Go platform: APIError, body limits, request ids, recoverer, rate limits, last-XFF client IP | `backend/internal/platform/httpx` | done |
| Access log uses the route pattern, never the raw path (tokens in URLs) | `httpx/accesslog.go` | done |
| Config: env only, fail fast listing every problem | `backend/internal/platform/config` | done |
| DB: pool limits, statement timeout, UTC, embedded expand/contract migrations | `backend/internal/platform/db` | done |
| Server timeouts, max header size, graceful shutdown, health check pings the DB | `backend/cmd/api/main.go`, `internal/app` | done |
| Docker: cross-compile, distroless nonroot, `.dockerignore` keeps `.env` out | `backend/Dockerfile` | done |
| IDOR test per endpoint; server-owned fields never taken from the client | trips module | step 3 |
| Compose: no published DB port, healthchecks, limits, loud missing secrets | `backend/deploy/` | step 3 |
| Encrypted, off-server, restore-tested backups; VM hardening | `backend/deploy/` + runbook | step 3 |
| Rollback by `:previous` image tag; smoke test a real route | deploy workflow | step 3 |
| Push permission only after a helpful action (never at start-up) | alarm / notifications | step 2 |
| Every fix gets a test that fails before and passes after | all steps | ongoing |
