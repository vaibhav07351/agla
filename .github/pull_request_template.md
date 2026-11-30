## What and why

<!-- One or two lines. Link the roadmap step, e.g. "Step 1a: city pack validator". -->

## How it was checked

<!-- Commands run, screens looked at (phone width, English and Hindi), devices used. -->

## Checklist

- [ ] New feature, module, endpoint or data shape: LLD written above and agreed (docs/engineering-standards.md section 7)
- [ ] Code sits in the right layer and module (docs/architecture.md, docs/engineering-standards.md); docs updated if structure changed
- [ ] Security: new attack surface named and controlled (docs/security.md); doc updated if the threat model changed
- [ ] No secrets, tokens or personal data in code, logs, tests or fixtures
- [ ] Every new user-visible string has English and Hindi
- [ ] External input validated (zod in the app, strict decoding and limits in the API)
- [ ] Tests added or updated; bug fixes have a test that failed before
- [ ] CI green (types, lint, format, tests, security scans)
- [ ] HANDOFF.md session log updated; docs/decisions.md updated if a decision was made
