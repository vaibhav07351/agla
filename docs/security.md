# Agla - security design and VAPT readiness

Goal: the app and API should pass an external penetration test (VAPT) without rework, because every
control below is built in from the first commit and checked automatically.
Standards used as the checklist: OWASP MASVS v2 (mobile), OWASP ASVS 5.0 level 2 (API and web viewer),
OWASP API Security Top 10 (2023). Each control lists the check that proves it.

## 1. What we protect (assets)

| Asset | Why it matters |
|---|---|
| A rider's live position (station) | Location of a person in real time: stalking risk. |
| On-device GPS coordinates (`features/location/`) | Precise location; must never leave the phone, be stored, or be logged. |
| Write token of a trip | Whoever holds it can fake someone's position. |
| View link | Whoever holds it can follow the rider until the trip ends. |
| App update channel (OTA) | Control of it means running code on every phone. |
| Server, database, secrets | Full compromise of all of the above. |

## 2. Threat model (STRIDE)

| Threat | Example | Control (section) |
|---|---|---|
| Spoofing | Attacker posts fake status to a trip | Write token, hashed, constant-time compare (3.1) |
| Tampering | Modified APK or OTA bundle | Release signing, Play App Signing, EAS Update code signing (3.6) |
| Repudiation | Abuse with no trace | Request ids, structured access logs without tokens (3.8) |
| Information disclosure | Guessing view links; link leaking via Referer; logs with tokens | 256-bit tokens, `Referrer-Policy: no-referrer`, log redaction, expiry (3.1, 3.4, 3.8) |
| Denial of service | Flooding trip creation or viewer polling | Rate limits, body limits, timeouts, cache (3.5) |
| Elevation of privilege | SQL injection, SSRF, path traversal | Parameterised queries, no outbound fetch from user input, strict routing (3.2) |

## 3. Controls

### 3.1 Tokens and access (ASVS V6/V7/V8, API1, API2)
- Write and view tokens: 32 bytes from a CSPRNG (`crypto/rand`), base64url. Stored only as SHA-256 hashes.
- Comparison with `subtle.ConstantTimeCompare`.
- Every request is authorised on the object: the token must match that exact trip (no IDOR).
  A malformed id, an unknown trip and a wrong token all answer the same 404 (no probing oracle);
  tokens and ids are shape-checked before any hash or query (`internal/trips/tokens.go`).
- Trips expire at arrival or after 3 h (hard cap); expired trips return 404, purged 24 h later.
- The view token gives read access to one trip only; no listing endpoints exist.
- The rider can end sharing at any time (`DELETE`), which works immediately.

### 3.2 Input and output (ASVS V1/V2, API3, API6, API8)
- JSON decoding with `DisallowUnknownFields`, max body 4 KB, strict types and ranges.
- Station ids, route and alarm index validated against the embedded city pack; never trusted.
- `displayName`: max 30 characters, Unicode letters/spaces only, stored and rendered as text.
- All SQL through pgx with parameters; no string-built queries (lint rule + review).
- Viewer page renders with `textContent` only; no `innerHTML` with data (checked in review: the
  page script never assigns HTML). Every `/v1/view` answer is shape-checked (`isTripView`) before
  rendering; line colours from the pack are accepted only as `#RRGGBB`.
- The app checks every share API answer with zod; it shares only an `https://` link of the exact
  `/t/{43-char token}` shape, so a bad answer cannot make it share another address.
- No endpoint fetches a URL supplied by a client (no SSRF surface).

### 3.3 Transport (MASVS-NETWORK, ASVS V12)
- TLS 1.2+ only via Caddy; HSTS `max-age=31536000; includeSubDomains`; target SSL Labs A+.
- Android `networkSecurityConfig`: cleartext disabled, only system CAs, no user-installed CAs.
- Certificate pinning: not in v1 (risk of locking users out on cert rotation outweighs the gain for
  station-level data). Revisit with backup pins if threat level rises.

### 3.4 Web viewer and HTTP headers (ASVS V3/V14)
- `Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self';
  font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`
  on the viewer page and its assets (`internal/viewer`); API responses keep the deny-all policy.
  No inline script or style (a Go test fails if the page gains one). Fonts are self-hosted
  (SIL OFL, licences in `internal/viewer/static/licenses/`); nothing loads from another origin.
- The page at `/t/{token}` is the same static file for every token, so it reveals nothing about
  which trips exist; only `/v1/view` answers 404. Assets are served from an allowlist built at
  start-up (exact names, no file system path from the request; traversal tested).
- The page is `Cache-Control: no-store` (its address holds the secret); assets are public and
  cached 5 minutes, fonts 30 days.
- The token never leaves the page except to `/v1/view` (same origin, `credentials: 'omit'`,
  `referrerPolicy: 'no-referrer'`). The access log records the route pattern, not the path.
- `Referrer-Policy: no-referrer` (the link is a secret), `X-Content-Type-Options: nosniff`,
  `Permissions-Policy` denying camera/mic/geolocation, `Cross-Origin-Opener-Policy: same-origin`,
  `Cache-Control: no-store` on API responses.
- CORS: none needed (viewer is same-origin); API rejects cross-origin browser calls by default.
- `robots.txt` disallows `/t/` and the page sends `X-Robots-Tag: noindex`.

### 3.5 Abuse and availability (API4, API6)
- Rate limits: trip creation 10/hour per install id and 30/hour per IP; status updates 1 per 3 s per
  trip; viewer reads 30/min per IP. 429 with `Retry-After`. The status limit is keyed by trip AND
  presented token (hashed), so someone who learns a trip id cannot use up the rider's quota
  (tested). The install id (`X-Install-Id`, a random v4 UUID kept in app preferences) is not a
  secret and can be faked, so the per-IP limit stays the real backstop; ids of any other shape
  are ignored and count per IP. Viewer page and assets: 120/min per IP.
- Known trade-off: Indian mobile networks put many phones behind one IP (carrier NAT), so the
  30/hour per-IP creation limit may block real riders at scale. Revisit with real traffic (raise
  it, or rely on install id plus Play Integrity).
- Server timeouts: `ReadHeaderTimeout` 5 s, `ReadTimeout` 10 s, `WriteTimeout` 10 s, `IdleTimeout` 60 s;
  `MaxHeaderBytes` 8 KB.
- Viewer cache (5 s) and ETags keep polling off the database.
- v2 option: Play Integrity check on trip creation if abuse appears.

### 3.6 Mobile app (MASVS-STORAGE, -PLATFORM, -RESILIENCE, -CODE)
- Tokens in `expo-secure-store` (Android Keystore). Nothing sensitive in AsyncStorage or logs.
- `android:allowBackup="false"`; no data in external storage.
- Only the needed permissions, each explained in-app before the system prompt.
- Location (`expo-location`, added 2026-12-01): **foreground only** (`ACCESS_FINE_LOCATION` /
  `ACCESS_COARSE_LOCATION`), asked only after `LocationPermissionSheet` explains why. No
  `ACCESS_BACKGROUND_LOCATION`, the `expo-location` config plugin is not registered, so no
  background task. Raw coordinates are used in memory to match the nearest station and are
  discarded: never persisted, never sent to the server, never logged (logs carry error codes
  only). Step 2's foreground service must re-review this entry before it adds background use.
- Foreground service, receivers and activities `exported="false"` unless they must be public;
  deep links only via verified App Links (`autoVerify`), parameters validated.
- No WebView. No dynamic code loading other than signed EAS Updates.
- Release builds: R8 minify + resource shrink, `debuggable=false`, Hermes bytecode.
- EAS Update **code signing** on (updates without a valid signature are rejected by the app).
- Play App Signing; upload key kept out of the repo.

### 3.7 Secrets and supply chain
- Secrets only in environment variables / EAS secrets; placeholders in `.env.example`.
- `gitleaks` in pre-commit and CI; the build fails on any finding.
- Lockfiles committed; `npm audit --omit=dev`, `osv-scanner`, `govulncheck` in CI; Renovate for updates.
- GitHub Actions pinned to commit SHAs, `permissions: read-all` by default.
- Docker image: distroless or Alpine, non-root user, read-only root filesystem; `trivy` scan in CI.

### 3.8 Logging and privacy (MASVS-PRIVACY, DPDP Act 2023)
- Structured logs with request id; tokens, view links and IPs-with-station are never logged together.
- Log redaction helper with a unit test that fails if a token pattern reaches the output.
- Data stored: route station ids, latest status, optional first name. Nothing else; no accounts.
  GPS coordinates are never part of it: only the derived station id ever leaves the device.
- Retention: deleted 24 h after a trip ends. Server logs kept 14 days.
- Privacy policy and Play Data safety form written from this list; in-app notice before first share
  (done in step 3b: "Anyone with the link can see which station you are at until the trip ends.
  Agla never sends your exact location.", shown once, remembered in preferences).
- The app deletes its copy of the write token when the trip arrives, is cancelled or the link
  is gone; the viewer link stops working at once on cancel and 15 minutes after arrival.

### 3.9 Server and hosting
- VM: SSH keys only, no root login, firewall allows 443 (and 22 from admin IP only), unattended security
  updates. Postgres not exposed publicly; app uses a least-privilege DB role (no DDL at runtime).
- Encrypted backups; restore tested once before launch.

## 4. Automated security testing (runs in CI from day one)

| Layer | Tool | Fails the build when |
|---|---|---|
| Secrets | gitleaks | any secret found |
| Go code | gosec, govulncheck, go vet | high finding or known vuln |
| TS code | eslint-plugin-security, tsc strict | error |
| Dependencies | npm audit, osv-scanner | high or critical |
| Container | trivy | high or critical |
| API (staging) | OWASP ZAP baseline + API scan against the OpenAPI file | medium or above |
| APK | MobSF static scan of the release APK | high finding |
| Headers / TLS | securityheaders check, testssl.sh | below A / weak cipher |

**Accepted findings** live in `frontend/security/audit-allowlist.json`: each one has a reason, the
control that limits it, and an expiry date after which the gate fails again
(`frontend/scripts/audit-gate.mjs`). Current entry: GHSA-qr28-fpjm-wq7f (decode-uri-component via
expo-router 57), limited by the incoming-link guard (`shared/navigation/link-guard.ts`), which drops
query strings and unknown paths before the router parses a link. Remove it at the Expo SDK 58 upgrade.

**Go toolchain:** `go.mod` requires Go 1.27.4 (fixes 11 standard-library advisories found on
2026-11-30); the Docker build image is pinned to the same version.

Unit tests that guard security behaviour: token hashing and constant-time compare, IDOR (token of
trip A on trip B returns 404), stale `seq` rejected, oversized and unknown-field bodies rejected,
expired trip returns 404, log redaction.

## 5. Pen-test readiness pack (kept current)

- `docs/architecture.md` + this file (scope, data flows, threat model).
- `backend/api/openapi.yaml` (every endpoint, every field, error codes).
- A staging environment and test build with a test-only API key list.
- Latest CI reports from section 4.
- Optional later: App Defense Alliance MASA assessment (independent security review badge on Google Play).
