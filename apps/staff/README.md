# @je-solar/staff

The staff pages on `staff.survey.je.co.th`: JE Solar's team signs in with LINE, lists the surveys,
opens one (every answer, a link to the pin on Google Maps, the notes and the history), and managers
record each survey's status and manage the team list. Design:
[ADR 0003](../../docs/adr/0003-staff-pages-sign-in-and-roles.md). API contract:
[docs/api.md](../../docs/api.md), "Staff API v1".

## Run

```sh
pnpm --filter @je-solar/staff typecheck
pnpm --filter @je-solar/staff test:coverage

# Preview in a desktop browser with a fake LIFF and an in-page fake API (localhost only):
VITE_LIFF_MOCK=1 pnpm --filter @je-solar/staff dev        # http://localhost:5174
# Switches: ?mock_role=manager|viewer|none (none = not on the team list yet), ?mock_fail=list

# Production build (both values required; the API URL must be an origin):
VITE_LIFF_ID=<staff liff id> VITE_API_BASE_URL=https://<api host> pnpm --filter @je-solar/staff build

# Image, from the repository root:
docker build -f apps/staff/Dockerfile \
  --build-arg VITE_LIFF_ID=<staff liff id> --build-arg VITE_API_BASE_URL=https://<api host> .
```

## How it works

- **Sign-in.** Its own LIFF app on the customer app's LINE Login channel. Every API call carries
  the LIFF ID token as a bearer token; the token stays in the SDK's memory. A 401 signs in again
  once (`liff.logout()` then `liff.login()`, or a reload inside LINE); a second 401 within two
  minutes shows an error instead of looping.
- **Roles.** The API decides. The page only hides what a viewer cannot do: the status form and
  the team page.
- **Status moves** offer exactly the domain's `nextStatuses`, so the form never shows a move the
  API would refuse. A quote is typed in baht and sent as integer satang.

## Layout

- `src/domain/`: the API's data as types, Thai labels, money and Bangkok-time formatting.
- `src/infrastructure/`: the API client (responses checked with Zod), the LIFF port and its real
  and mock adapters, the sign-in loop guard, the preview's fake API.
- `src/ui/`: React pages; `session.ts` turns any 401 into signing in again.
- `build/`: the CSP and the build-time env guard used by `vite.config.ts`.
