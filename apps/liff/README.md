# @je-solar/liff

The customer page opened from JE Solar's LINE OA: consent, house pin, the home (roof, bill,
daytime use, extras), then the preliminary estimate and one tap to send. Design:
[ADR 0001](../../docs/adr/0001-je-solar-site-survey-app.md) §8 and
[ADR 0002](../../docs/adr/0002-liff-app-static-vite-leaflet.md). API contract:
[docs/api.md](../../docs/api.md).

## Run

```sh
pnpm --filter @je-solar/liff typecheck
pnpm --filter @je-solar/liff test:coverage

# Preview in a desktop browser with a fake LIFF and an in-page fake API (localhost only):
VITE_LIFF_MOCK=1 pnpm --filter @je-solar/liff dev        # http://localhost:5173
# Switches: ?mock_client=0 (outside LINE), ?mock_estimator=off,
#           ?mock_fail=config,estimate,submit,send

# Production build (both values required; the API URL must be an origin):
VITE_LIFF_ID=<liff id> VITE_API_BASE_URL=https://<api host> pnpm --filter @je-solar/liff build

# Image, from the repository root:
docker build -f apps/liff/Dockerfile \
  --build-arg VITE_LIFF_ID=<liff id> --build-arg VITE_API_BASE_URL=https://<api host> .
```

`vite preview` sends the production security headers, so a mock build served with it shows CSP
problems before an image is built.

## Layout

- `src/domain/`: pure rules: the draft and its validation, the request bodies, the chat summary,
  dates, money and labels.
- `src/infrastructure/`: the API client (responses checked with Zod), the LIFF port and its real and
  mock adapters, geolocation, the preview's fake API.
- `src/ui/`: React screens; `state.ts` is the wizard's reducer.
- `build/`: the CSP and the build-time env guard used by `vite.config.ts`.
