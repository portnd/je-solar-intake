# 0002. The LIFF app: a static Vite + React page with Leaflet and OpenStreetMap

- **Status:** Proposed
- **Date:** 2026-12-09
- **Deciders:** Founder (sole decision-maker), Claude
- **Related:** [ADR 0001](0001-je-solar-site-survey-app.md) §7 and §8 (amended here), §9;
  [ENGINEERING_STANDARDS](../ENGINEERING_STANDARDS.md) §5 (strict CSP), §6; [docs/api.md](../api.md)

## Context

ADR 0001 planned `apps/liff` as Next.js with Tailwind and a Google Maps satellite map. Three
things changed on 2026-12-09:

- **No added cost.** The founder ruled out every new paid service. Google Maps needs a billing
  account on a Google Cloud project, so it is out.
- **A strict CSP.** The page holds a home location and sends it with the customer's LINE identity.
  A Next.js page carries inline bootstrap scripts, so its CSP needs nonces or `'unsafe-inline'`,
  which in turn need a server per request. A static page with no inline script lets nginx send one
  fixed policy with `script-src 'self'`.
- **Interim hostnames.** The `je.co.th` DNS is at JE's host, so v1 may launch on another domain.
  No hostname may be written into the app or its image.

The page has no server-side work: it calls the survey API from the browser with LINE's ID token.

## Decision

1. **Stack.** `apps/liff` is a single-page app built by Vite (React, TypeScript strict), served as
   static files by `nginxinc/nginx-unprivileged` (non-root, port 8080) behind Caddy. No Next.js,
   no Tailwind (plain CSS with custom properties), no server runtime.
2. **Map.** Leaflet with OpenStreetMap's standard tiles (`tile.openstreetmap.org`), attribution
   shown. A fixed centre pin as in ADR 0001 §7; the customer drags or zooms the map, or uses the
   phone's position. No address search in v1. Leaflet loads only on the location step.
   _Amended 2026-12-09 (founder): customers could not tell which roof was theirs on a street map,
   so the map now opens on satellite imagery (Esri World Imagery from
   `ibasemaps-api.arcgis.com`, "Powered by Esri" attribution) with a button to switch to the
   OpenStreetMap street map. The imagery key comes from a free ArcGIS Location Platform account
   with no payment method, so going past the free tier (2M tiles a month) stops the tiles instead
   of billing. Basemap privilege only, one-year expiry (renew it, then redeploy). `IMAGERY_API_KEY`
   in `deploy/.env`; without it the page shows the street map only._
   _Amended again 2026-12-09: the key first shipped in the page, relying on its referrer limit, but
   Esri served tiles to any referrer, so anyone could copy the key and spend the free quota. The
   page now asks its own server for `/tiles/imagery/{z}/{y}/{x}` and the image's nginx fetches the
   tile from Esri with the key (`IMAGERY_KEY` build arg, written into nginx.conf only; the build
   fails if it appears in the bundle, and refuses it under a `VITE_` name). nginx accepts zoom 5–19
   only, refuses requests a browser marks `cross-site`, limits each customer IP to 15 tiles a second
   (burst 120, real IP from Caddy's `X-Forwarded-For`), sends Esri no customer header, and verifies
   Esri's certificate. Tile caching stays as Esri sends it. `img-src` needs no Esri host any more;
   the page only learns whether satellite is on (`VITE_SATELLITE=1`). `vite dev`/`preview` proxy the
   same route when `IMAGERY_KEY` is set in the environment._
3. **Fonts.** IBM Plex Sans Thai, self-hosted from `@fontsource`, with Thai system fonts as
   fallback. No font CDN.
4. **LIFF SDK.** The pluggable build (`@line/liff/core` plus only the modules called), which keeps
   analytics, profile, share-target and sub-window code out of the page.
5. **CSP.** One policy in `apps/liff/build/csp.ts`, mirrored in `apps/liff/nginx.conf` and checked
   equal by a test:
   `script-src 'self' https://static.line-scdn.net/lui/edge/versions/` (the SDK's own alert for
   the Android external-browser login), `style-src 'self'` (no `'unsafe-inline'`: Leaflet and React
   style through the CSSOM), `img-src 'self' data: https://tile.openstreetmap.org` (satellite tiles are same-origin),
   `connect-src 'self' <API origin> https://api.line.me https://liffsdk.line-scdn.net`,
   `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'none'`, `form-action 'none'`.
6. **Configuration at build time.** `VITE_LIFF_ID` and `VITE_API_BASE_URL` are Docker build args.
   The build refuses an API URL that is not an origin, and the image refuses one that is not
   https. The Dockerfile writes the same origin into the CSP's `connect-src`, so the hostname is
   never hard-coded.
7. **Preview mode.** `VITE_LIFF_MOCK=1` swaps in an in-memory LIFF and an in-page fake API so the
   app runs in a desktop browser. It can never reach production: the build refuses it next to any
   API URL, the app refuses it on any host but localhost, the Dockerfile clears it, and the mock
   code is dead-code-eliminated from a normal build (the image build fails if it is found).
8. **The chat message is the staff channel in v1.** With no staff pages yet (ADR 0001 §9), the
   summary the customer sends with `liff.sendMessages` carries the full survey for JE's staff: the
   reference code, a map link, the roof, phase, bill, household answers, chosen dates, the note
   and, if one was shown, the estimate. The customer reads the exact text before submitting. It
   never carries a LINE id or a PEA number.

## Alternatives considered

### Next.js with nonces

- **Pros:** the plan in ADR 0001; server rendering.
- **Cons:** a Node server per request to mint nonces, for a page with no server-side work.
- **Why not chosen:** the static page gets a stricter policy with less to run.

### Google Maps or another paid map

- **Pros:** satellite imagery helps the customer find their roof; Places search.
- **Cons:** billing on a Google Cloud project.
- **Why not chosen:** the founder's no-added-cost rule. Revisit if JE wants satellite imagery and
  accepts the cost.

## Consequences

### Positive

- One fixed, strict CSP; no inline script anywhere.
- The image is static files on a non-root nginx; nothing to patch beyond nginx and the bundle.
- The app runs and can be checked in a desktop browser without a LINE account.

### Negative

- Satellite imagery depends on Esri's free tier and on a key that expires yearly; when either
  lapses the satellite layer goes blank and the customer can still switch to the street map.
- OpenStreetMap's tile servers are a free community service with a usage policy (no heavy use;
  valid referrer). Survey volume is far below it. **TO VERIFY** (owner: Claude, before go-live):
  re-read the tile usage policy; a self-hosted tile cache is the fallback.

### Risks and follow-ups

| Item                                                                               | Owner   | When           |
| ---------------------------------------------------------------------------------- | ------- | -------------- |
| LIFF endpoint URL and `chat_message.write` scope set in the LIFF app settings      | Founder | before go-live |
| The SDK's external-browser alert may render unstyled under `style-src 'self'`      | Claude  | first deploy   |
| The API exposes `Retry-After` to the LIFF origin (`Access-Control-Expose-Headers`) | Claude  | API PR         |
