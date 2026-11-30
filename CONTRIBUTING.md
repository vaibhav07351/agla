# Contributing to Agla

Welcome. This page gets you from zero to a green build, and explains how we work together.

## Read first (20 minutes)

1. `HANDOFF.md` - what is happening now, who owns what, the session log.
2. `docs/roadmap.md` - the build steps and what v1 is.
3. `docs/architecture.md` - system design and code structure (where everything goes).
4. `docs/engineering-standards.md` - how we design and write code: principles, patterns, layer
   rules (enforced by lint and tests), and the short LLD to write before a new feature.
5. `docs/security.md` - threat model and the rules every change must follow.
6. `CLAUDE.md` - conventions (also read automatically by Claude Code).

## Setup

Prerequisites: Git, Node.js 20, Go 1.27.4 or newer. Later (step 2): Android Studio with an
emulator or a real Android phone, Java 17.

```
git clone <repo url>
cd agla/frontend
npm ci
npx tsc --noEmit
npm run lint
npm test
npm run audit:deps
npm run web          (opens the app in a browser at http://localhost:8083)

cd ../backend
go vet ./...
go test ./...
go run golang.org/x/vuln/cmd/govulncheck@v1.1.4 ./...
```

Use `npm ci`, never `npm install`, unless you are deliberately changing dependencies (then commit
the regenerated `package-lock.json`, never edit it by hand).

You do not need any secrets to build or test. `frontend/.env.example` lists the optional values.

## How we work

- **Start of a session:** pull, read `HANDOFF.md`, pick or confirm your task in "Who is doing what".
- **End of a session:** add a dated entry to the session log in `HANDOFF.md` (what changed, what is
  next, anything blocked), and update the task table. If you made a lasting choice, add a row to
  `docs/decisions.md`.
- **Branches:** never push to `main`. Use `<name>/<topic>` (for example `vimal/city-pack`).
- **Pull requests:** small and focused, CI green, the PR template checklist filled in, one review
  from the other person before merging. Vaibhav merges to `main`.
- **Commit messages:** plain ASCII, one line, say what changed (for example
  `add city pack validator, step 1a`).
- **Disagreements on design:** write the options in the PR, decide together, record it in
  `docs/decisions.md`.

## Rules that CI or review will hold you to

- Code goes in the layer and module described in `docs/architecture.md`, following
  `docs/engineering-standards.md`; layer boundaries are checked by lint and an architecture test.
- New feature, module, endpoint or data shape: the short LLD (engineering-standards.md section 7)
  goes in the PR description and is agreed before the code.
- Every user-visible string goes through i18n with both English and Hindi.
- Every API answer is parsed with a zod schema; every server input is validated and size-limited.
- No secrets, tokens or personal data in code, logs, tests, fixtures or commits.
- No new library without agreeing it first (say why in the PR).
- Dependency exceptions only through `frontend/security/audit-allowlist.json`.
- New behaviour comes with tests; every bug fix with a test that failed before it.

## Personal data: ride recordings

Ride recordings (sensor logs, tower ids, GPS) show where a real person travels and when. Do not
commit raw recordings. Keep them in the private shared folder; commit only anonymised test
fixtures (station sequence and timings, no coordinates or real timestamps) and the derived tower
map.

## Using Claude Code here

The repo is self-contained: `CLAUDE.md` and `docs/` hold every rule a Claude session needs. Ask it
to read `HANDOFF.md` at the start and to add the session log entry at the end.
