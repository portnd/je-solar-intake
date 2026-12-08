# CLAUDE.md — JE Solar site-survey app

JE Solar's own LIFF app (site survey and preliminary estimate). It belongs to JE Solar and is
built and run by the agency. It is not part of Agency OS and shares no code or data with it at
runtime.

## Read before any work

- `docs/adr/0001-je-solar-site-survey-app.md`: the design, the rollout and the open items.
- `docs/ENGINEERING_STANDARDS.md`: mandatory for every change. Deviations need an ADR in `docs/adr/`.

## Non-negotiables

- Every function ships with tests in the same change; run them and report real results.
- Security and performance on every change: deny-by-default authz, strict input validation, secrets
  only in config, sealed personal data, no N+1, nothing slow inside a request.
- The domain stays pure (no I/O, clock or randomness); dependency-cruiser enforces the layers.
- Database: SQL-first forward-only migrations, UUIDv7, `timestamptz`, constraints by default.
- Never deploy without the founder's instruction.

## Conventions

- Talk to the user in Thai. Code, identifiers, commits and ADRs in English.
- Conventional Commits.
