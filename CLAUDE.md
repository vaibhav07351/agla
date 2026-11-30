# Agla - engineering conventions

Agla wakes metro riders one stop before their station (works underground, offline) and lets the
person waiting follow the trip on a web link. Delhi NCR rail in v1, Android first, English + Hindi.

Frontend: Expo SDK 57 + Expo Router + TypeScript, plus a Kotlin Expo module for the station engine.
Backend: Go + PostgreSQL behind Caddy.

**Two contributors (Vaibhav, Vimal).** At the start of every session read `HANDOFF.md` and
`docs/roadmap.md`. Before ending a session, add a dated entry to the `HANDOFF.md` session log
(what changed, what is next, blockers) and update its task table; record lasting choices in
`docs/decisions.md`. Anything the other person needs to know goes in `docs/` or `HANDOFF.md`,
never only in a chat or a local file.

**Source of truth before any change:** `docs/architecture.md` (system design + LLD),
`docs/engineering-standards.md` (how to design and code: principles, patterns, layer rules,
feature LLD template), `docs/security.md` (threat model, controls, security gates),
`docs/lessons-applied.md`. New feature, module, endpoint or data shape: write the short LLD
(engineering-standards.md section 7) and agree it BEFORE coding.
Security and design come first: follow these docs in full for every change, however small.
Workflow: `CONTRIBUTING.md`.

## Projects and commands

| Path | What it is | Checks |
|---|---|---|
| `frontend/` | Expo app | `npx tsc --noEmit` - `npm run lint` - `npm run format:check` - `npm test` - `npm run audit:deps` |
| `backend/` | Go share API | `gofmt -l .` - `go vet ./...` - `go test ./...` - `go run golang.org/x/vuln/cmd/govulncheck@v1.1.4 ./...` |
| `docs/` | Architecture, security, lessons | none |

Run commands from inside the folder they belong to. CI (`.github/workflows/ci.yml`) runs all of the
above plus gitleaks, gosec, trivy and OSV; every action is pinned to a commit SHA.

## Rules specific to Agla

- **Every user-visible string goes through i18n** (`frontend/src/shared/i18n`): add the key to
  `strings.en.ts` and `strings.hi.ts` (tsc fails if Hindi is missing). No hardcoded copy in components.
- **Every screen shows the language pill** (`shared/ui/LanguagePill.tsx`).
- **Offline first:** the alarm, map and station estimate never depend on the network. Only sharing does.
- **Every API answer is parsed with a zod schema** (`apiRequest(path, schema)`); never trust a shape.
- **Capability tokens** (trip write/view tokens) only in headers or SecureStore; never in URLs we log,
  never in AsyncStorage, never in logs.
- **Incoming links** go through `shared/navigation/link-guard.ts`; add a path to its allowlist only
  with a test.
- **Dependency exceptions** only via `frontend/security/audit-allowlist.json` with reason, control and
  expiry; never lower the gate.
- **Station engine logic** lives in pure Kotlin (no Android imports) and is unit-tested with recorded
  rides; the Android service only wires sensors to it.
- Metro line colours are data (city pack), not theme tokens.

## Architecture (summary; details in docs/architecture.md)

Frontend layering: screens -> feature hooks -> services -> repositories/adapters -> SDK/native.
Features under `frontend/src/features/` (`cities`, `map`, `trip`, `engine`, `alarm`, `share`,
`settings`, `update`, `tour`, `brand`, `home`); generic code in `frontend/src/shared/`.
Routes in `src/app/` stay thin. A feature talks to another only through its public service.

Backend: `cmd/api` starts the server; `internal/platform/*` is shared infrastructure; `internal/app`
wires routes; one package per module (`trips`, `appconfig`, `citypack`, `viewer`) with `model.go`,
`service.go`, `handler.go`, `pgrepo.go`, tests. Handlers decode, call a service, encode. Services
depend on repository interfaces. Every query parameterised, every error wrapped, client errors as
`{ code, message }`, migrations expand/contract.

## General conventions

Prettier is the formatter of record; `lint` never fixes (`lint:fix` is separate). No `any`; explicit
types and discriminated unions. One component per file; no barrel files. No `console.*` (use the
logger). Never swallow errors. Haptics only via `shared/feedback/haptics`, always with a visual
change. Animations use Reanimated (transform and opacity) and respect reduce motion. Theme: light by
default, Light / Dark / System. Keep UI files under ~300 lines, services under ~500.

## Done means

Layer boundaries are enforced: `npm run lint` (no-restricted-imports per feature) and
`go test ./...` (internal/app/architecture_test.go) fail on a violation. Never disable them to
make a change pass; fix the design instead.


Types, lint, format, tests and both security scans pass; the change sits in the right layer and
module per architecture.md; security.md updated if the attack surface changed; touched screens
checked at phone width in English and Hindi.
