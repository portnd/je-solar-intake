# JE Solar site-survey app

A LIFF app opened from JE Solar's LINE Official Account. The customer pins their house on a map,
tells us about the roof and their electricity use (from PEA's bill history with consent, or the bill
amount), picks survey dates and sees a preliminary estimate. All the figures behind the estimate are
set by JE's engineers. Design: [ADR 0001](docs/adr/0001-je-solar-site-survey-app.md).

This app belongs to JE Solar (บริษัท จีรวรินทร์ เอ็นจิเนียริ่ง จำกัด): its customers, data and pricing
figures. It is built and run by the agency and shares nothing at runtime with Agency OS.

## Layout

| Path              | What                                                                              |
| ----------------- | --------------------------------------------------------------------------------- |
| `packages/kernel` | Result, error catalog, branded ids, Clock, UUIDv7                                 |
| `packages/domain` | The pure domain: estimator, tariff, intake validation, lifecycle, reference codes |
| `apps/api`        | Fastify API, migrations and the PEA worker (next PR)                              |
| `apps/liff`       | The customer-facing LIFF app (later PR)                                           |
| `apps/staff`      | The staff pages: survey list, status changes, team list (ADR 0003)                |
| `docs/`           | ADRs and the engineering standards this repository follows                        |

## Develop

Requires Node 24 (`.nvmrc`) and pnpm (via Corepack).

```bash
pnpm install
pnpm verify          # format, lint, depcruise, types, tests with coverage, build
pnpm test:mutation   # Stryker on the pure packages (nightly in CI)
```

## Status

Phase 1 in progress. Nothing is deployed yet; it will run on the agency's stage 0 server as its own Compose project (ADR 0001 §1). See ADR 0001 §12 for the rollout and the open items
marked **TO VERIFY**.
