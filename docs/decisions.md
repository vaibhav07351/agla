# Decision log

One line per decision so nobody re-argues a settled question. Newest on top.
Change a decision by adding a new row that replaces it, never by editing the old one.

| Date | Decision | Why | Decided by |
|---|---|---|---|
| 2026-12-02 | Viewer v1 shows the route as a vertical list of stops in line colours, not the schematic map (replaces the 2026-11-30 row) | Readable on any small phone, no map code on a public page; the map can come later | Vaibhav (to confirm with Vimal) |
| 2026-12-02 | Viewer page is plain HTML + ES modules served by the Go API (`internal/viewer`), no build step; fonts self-hosted | Smallest attack surface under a strict CSP; nothing loads from another origin | Vaibhav |
| 2026-12-02 | `GET /v1/view` adds `elapsedSeconds` per stop, computed by the server from its pack | One timetable calculation (server) instead of a third copy in the page | Vaibhav |
| 2026-12-02 | Trip creation also limited to 10/hour per `X-Install-Id` (random id, not a secret); IP limit stays | Per-phone fairness behind carrier NAT; the IP limit remains the real backstop | Vaibhav |
| 2026-12-02 | First share shows a one-time privacy notice; cancel ends the link, arrival keeps it 15 min | Privacy before sharing (DPDP); the person waiting sees "arrived" | Vaibhav |
| 2026-12-01 | Trip endpoints answer 404 for a malformed id, unknown trip and wrong token alike | No way to probe which trips exist (IDOR oracle) | Vaibhav |
| 2026-12-01 | Server embeds a byte-identical copy of the city pack, written by the app's pack builder and test-checked | Go can only embed files inside its module; one source keeps app and server in agreement | Vaibhav |
| 2026-12-01 | Trip status states are riding, alarm, arrived; arrived keeps the link 15 min more | Enough for the viewer; no extra states until the engine needs them | Vaibhav |
| 2026-12-01 | Use `expo-location` (Android) + `navigator.geolocation` (Web) behind `features/location/adapters/location.adapter.ts` | Enables offline GPS auto-boarding and live surface/elevated station tracking before Step 2 Kotlin sensors | Vimal |
| 2026-12-01 | Octilinear (`0/45/90` deg) precomputed schematic layout with 2D label collision filtering | Prevents label overlap in dense central Delhi and matches familiar NCR metro map geometry | Vimal |
| 2026-11-30 | Layer boundaries enforced by tooling: ESLint no-restricted-imports per feature, Go architecture test | Design rules that only live in docs drift; CI catches violations | Vaibhav |
| 2026-11-30 | docs/engineering-standards.md is the coding standard; new features get a short LLD before code | Two contributors need one shared way to design and write code | Vaibhav |
| 2026-11-30 | Dependency exceptions only via frontend/security/audit-allowlist.json with reason, control, expiry | Keeps the security gate strict without blocking on unfixable upstream issues | Vaibhav |
| 2026-11-30 | Go 1.27.4 minimum | Fixes 11 standard-library advisories that our code reaches | Vaibhav |
| 2026-11-30 | Security-first and design-first: docs/architecture.md and docs/security.md are the source of truth | Built to pass a pen test (VAPT) without rework | Vaibhav |
| 2026-11-30 | In-house typed i18n (EN + HI), no i18n library | Two languages, compile-time completeness, no extra dependency | Vaibhav |
| 2026-11-30 | Capability links instead of accounts in v1 | Nothing to log in to; tokens hashed, expire with the trip | Vaibhav |
| 2026-11-30 | Station engine in Kotlin (pure core + Android shell) | Must keep running while the app is in the background | Vaibhav |
| 2026-11-30 | Viewer uses the schematic line map, street map is v2 | Street maps need paid or offline map tiles | Vaibhav |
| 2026-11-30 | Stack: Expo SDK 57 + Go + PostgreSQL | Proven in production by the team; one typed language per side; small, fast server | Vaibhav |
| 2026-11-30 | v1 scope: Delhi NCR incl. Rapid Metro, Aqua Line, Namo Bharat, Meerut Metro; Android only | Real trips cross operators; Android can read tower ids | Vaibhav |
| 2026-11-30 | Name: Agla (backup: Utro) | Every NCR announcement starts with "Agla station"; no app conflict found | Vaibhav |
