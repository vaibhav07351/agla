# Engineering standards: system design, LLD and coding style

How we design and write every piece of Agla. `docs/architecture.md` says WHAT the system is;
this file says HOW to design and code any change so it fits. Lint rules and an architecture test
enforce the boundaries (section 8), so a violation fails CI, not just review.

## 1. The design flow for any change

```
system design (architecture.md)  ->  feature LLD (section 7 template)  ->  code + tests  ->  docs updated
   what parts exist, how data        types, interfaces, states,          smallest change      architecture.md /
   flows, what fails                 errors, files, tests                that fits the LLD    security.md if changed
```

- Small change inside one module (a fix, a field, a string): no LLD; follow sections 2 to 6.
- New feature, new module, new endpoint, new screen flow, or a change to data shape: write the
  short LLD (section 7) in the PR description or in `architecture.md` BEFORE coding, and agree it.

## 2. Principles, with where they live in our code

| Principle | What it means here | Example in Agla |
|---|---|---|
| Single responsibility | One file, one job. Split when a file starts doing two things. | `link-guard.ts` only decides which paths are allowed; `+native-intent.tsx` only calls it. |
| Dependency rule | Dependencies point inward: UI -> services -> interfaces. Infrastructure implements interfaces; business rules never import infrastructure. | Go `trips` service will depend on a `Repository` interface; `pgrepo.go` implements it. |
| Dependency inversion and injection | Pass collaborators in (constructor or function parameter); never create a service, client or clock inside business code. | Engine core takes `Clock`, `SensorSource`; `NewRouter(cfg, db Pinger)` takes its database. |
| Open/closed via data and strategies | Add behaviour by adding data or a strategy, not by editing a long if/else. | New city = new pack JSON; Namo Bharat differs by `LineParams`, not by `if (line === ...)`. |
| Interface segregation | Ask for the smallest interface you need. | Health check needs only `Ping`, so `Pinger`, not a whole pool. |
| Functional core, imperative shell | Decisions are pure functions (easy to test); I/O sits at the edges. | `translate`, `guardIncomingPath`, trip state machine, route planner, engine core: pure. Screens, SDK calls, HTTP: shell. |
| Make illegal states unrepresentable | Model state with discriminated unions and state machines, not loose flags. | Trip: `idle -> planned -> active -> alarming -> arrived / cancelled`; invalid transitions throw. |
| Validate at every boundary | Untrusted data is parsed into a typed value once, at the edge, then trusted inside. | `apiRequest(path, schema)` (zod); Go `DecodeJSON` with unknown-field rejection and size limits. |
| Errors are values with types | Throw or return typed errors; map them to user messages in hooks/handlers only. | `ApiError` / `NetworkError`; Go `httpx.APIError {code, message}`. |
| No hidden global state | Singletons only in the composition root; module-level state only for caches with a clear owner. | Providers in `app/_layout.tsx`; Go wiring in `internal/app`. |

## 3. Patterns we use (and only these, unless agreed)

| Pattern | Use it for | Where |
|---|---|---|
| Repository | All persistence (AsyncStorage, SecureStore, SQL) | `features/*/repositories/`, Go `pgrepo.go` |
| Adapter | Wrapping an SDK or native module behind our own typed interface | `features/engine/engine.adapter.ts` (only importer of the native module), `shared/api/client.ts` |
| Service | Business rules and orchestration; no I/O details | `features/*/services/`, Go `service.go` |
| State machine | Anything with a lifecycle (trip, alarm) | `features/trip/trip.machine.ts` |
| Strategy (as data) | Per-line or per-city behaviour | `LineParams`, city packs |
| Observer with cleanup | Subscriptions (engine events, app state, connectivity) | Every `subscribe` returns its unsubscribe; effects return it |
| Composition root | Creating and wiring real implementations | `app/_layout.tsx` (providers), Go `internal/app/router.go` |

Do not add: base classes for reuse, service locators, event buses for direct calls, generic
"manager" or "helper" grab-bags, barrel files.

## 4. Frontend layers and allowed imports (enforced by ESLint)

| Layer | Folder | May import | Must not |
|---|---|---|---|
| Routes | `src/app/` | feature `screens/` and `components/`, `shared/` | feature services, repositories, adapters |
| Screens and components | `features/x/screens`, `components` | own hooks, own components, other features' `components/` and `hooks/`, `shared/` | SDKs, repositories, `fetch`, native modules |
| Hooks | `features/x/hooks` | own services, other features' `services/` and `hooks/`, `shared/` | repositories of other features |
| Services | `features/x/services` | own repositories and adapters, other features' `services/`, `shared/` | React, UI, other features' repositories |
| Repositories and adapters | `features/x/repositories`, `*.adapter.ts` | SDKs, `shared/api`, `shared/storage` | anything UI |
| Pure helpers | `features/x/utils` | own types, `shared/` | I/O of any kind (they stay pure, so any layer of the feature may use them) |
| Shared | `src/shared/` | other `shared/`, `theme/` | anything in `features/` or `app/` |

Providers (`*Provider.tsx`, e.g. `TourProvider`) hold app-wide state and count as the hook layer.

Cross-feature rule: another feature's `repositories/` and adapters are private. Talk to a feature
through its `services/` (data and rules) or its `components/` and `hooks/` (UI).

## 5. Backend layers (enforced by an architecture test)

```
cmd/api  ->  internal/app  ->  internal/<module>  ->  internal/platform/*
(start)      (wiring only)     handler -> service -> repository interface <- pgrepo
```

- `internal/platform/*` never imports `internal/app` or any domain module.
- Domain modules never import `internal/app` or `cmd`.
- `cmd/api` imports only `internal/app` and `internal/platform/*`.
- Inside a module: `handler.go` decodes, calls the service, encodes (no SQL, no rules);
  `service.go` holds rules and permission checks and depends on interfaces from `model.go`;
  `pgrepo.go` is SQL only, every query parameterised. A module talks to another module through
  that module's service or a small interface it declares itself.

## 6. Coding style

- **Types:** strict TypeScript, no `any` (use `unknown` and narrow), explicit return types on
  exported functions, `readonly` for data that should not change, discriminated unions for state.
- **Functions:** small, one level of abstraction, early returns over nesting, no boolean
  parameters that switch behaviour (make two functions), max ~40 lines as a smell, not a rule.
- **Files:** one component per file; UI files under ~300 lines, services under ~500; split
  before that.
- **Naming:** say what it is in the domain (`stationEstimate`, `alarmAt`), not the mechanism
  (`data2`, `handleStuff`). Files: `kebab-case.ts`, components `PascalCase.tsx`, Go per Go style.
- **Side effects:** every effect cleans up; every listener has a matching remove; every timer is
  cleared; every outbound call has a timeout.
- **Errors:** never swallow; log with context through the logger (no `console`), then rethrow or
  return a typed failure. Never log tokens or personal data.
- **Comments:** explain WHY (a constraint, a trade-off, a security reason), never restate the code.
- **Performance:** no O(n^2) over stations or trips, no N+1 queries, no work in render that can be
  memoised or precomputed (the city pack builder precomputes map coordinates).
- **Tests:** pure logic gets unit tests next to it (`x.ts` -> `x.test.ts`); every bug fix gets a
  test that failed before; security behaviour has explicit tests (docs/security.md section 4).

## 7. Feature LLD template (write before coding a new feature)

Keep it under one screen. Put it in the PR description, or in `architecture.md` if it is a lasting
part of the system.

```
Feature: <name>                          Roadmap step: <n>
Purpose: <one line, the user outcome>
Example: <one real case with values, e.g. Riya, Kashmere Gate 9:02 -> Hauz Khas, alarm 9:26>

Public interface (what other code calls):
  <function / type signatures, or endpoints with request and response shapes>

Data and state:
  <types, state machine states and transitions, storage keys or tables>

Flow:
  <numbered steps or a small arrow diagram, each hop naming the layer>

Errors and failure modes:
  <offline, timeout, invalid input, half-written data, retries; what the user sees>

Security surface:
  <new input, storage, permission, token, endpoint; the control for each (security.md)>

Non-functional impact:
  <offline behaviour, battery, latency, scale, data retention>

Files:
  <new and changed files, each with its layer>

Tests:
  <unit, integration, security tests to add>
```

## 8. How the boundaries are enforced

- **Frontend:** `frontend/eslint.config.js` has `no-restricted-imports` rules generated per
  feature folder: shared cannot import features, routes cannot import services or repositories,
  no feature can import another feature's repositories, only the engine adapter can import the
  native engine module. `npm run lint` fails on a violation.
- **Backend:** `backend/internal/app/architecture_test.go` parses every Go file and fails if a
  package imports across the rules in section 5. `go test ./...` fails on a violation.
- **Review:** the PR template asks for the layer and module of each new piece and the LLD link
  for new features.
