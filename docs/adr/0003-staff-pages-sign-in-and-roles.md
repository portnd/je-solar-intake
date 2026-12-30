# 0003. Staff pages: LINE sign-in through a second LIFF app, enrolment by code, two roles

- **Status:** Accepted
- **Date:** 2026-12-09
- **Deciders:** Founder (sole decider), Claude
- **Related:** [0001](0001-je-solar-site-survey-app.md) §9, §12 step 5; [0002](0002-liff-app-static-vite-leaflet.md)

## Context

Until now staff have learned about a survey only from the summary the customer sends into the OA
chat (0001 §9, amended). They cannot list surveys, record where each one stands or see the pin on a
map. On 2026-12-09 the founder asked for the staff pages.

0001 §9 already fixes the outline:

- staff sign in with LINE Login, with no separate identity provider;
- an allowlist in `survey.staff` stores an HMAC of the LINE user id, a label and a role (`viewer`
  or `manager`);
- the pages run on their own origin;
- every read of personal data and every change writes an audit event in the same transaction.

The schema for this shipped in migration 0001. What 0001 leaves open is how the browser proves who
is signing in, and how the first and later staff are enrolled without anyone handling raw LINE user
ids.

## Decision

1. **Sign-in.**
   - A second LIFF app on the same LINE Login channel (2013073153), with its endpoint on the staff
     origin (`staff.survey.je.co.th`).
   - LIFF signs staff in inside LINE, and through LINE Login in a desktop browser.
   - Every staff request carries the LIFF ID token as a bearer token. The API verifies it exactly as
     for customers (the same verifier: LINE checks the signature; the API checks issuer, audience,
     expiry and subject), then looks up the active staff row by `HMAC(line user id)`.
   - No session store, no cookies, and so no CSRF surface.
   - An expired token is a 401. The page signs in again.
2. **Deny by default.**
   - Routes declare `auth: 'staff'` and the role they need. `viewer` reads; `manager` also changes
     status and manages staff (0001 §9).
   - An unknown or inactive person gets 403 on everything except `GET /v1/staff/me`.
3. **Enrolment by code.**
   - `GET /v1/staff/me` answers a person who is not staff with an **enrolment code**: the
     base64url of their own `HMAC(line user id)`. The code is not the LINE id, and it grants
     nothing by itself.
   - The person sends the code to a manager. The manager adds it with a label and a role.
   - The first manager is added on the server with the `add-staff` command (`added_by` is NULL only
     for that row, as the schema already requires).
   - A manager cannot deactivate or demote themselves. The last active manager cannot be removed.
4. **What staff see.**
   - **The list** shows each survey's reference code, submit time, status, usage kind, bill
     amount, roof type, estimate summary, source and quote. It holds no location, notes or
     identifiers, so reading it is not audited.
   - **Opening a survey** reveals the pin, the notes and every answer. It writes `intake.viewed` in
     the same transaction as the read.
   - **Status changes** follow the domain's lifecycle (`changeStatus`), with an optional staff note.
     A won survey keeps its quote. Each change writes `intake.status_changed` with `from` and `to`.
   - **Staff changes** write `staff.added` and `staff.updated`.
   - The customer's LINE id stays sealed. Staff match a survey to its chat by the reference code.
5. **The staff web app.**
   - `apps/staff`, with the same stack, CSP approach and nginx image pattern as `apps/liff`.
   - All text is Thai. It has its own origin, added to the API's CORS origins.
   - **Out of scope here:** the Agency OS export (0001 §11), in its own PR.
6. **Estimator settings (amended 2026-12-09).**
   - Managers edit JE's figures on a "ราคา" page: offers, tariff, yield, usage shares, planned
     loads and the buy-back rate.
   - Each save is a new row in the append-only `survey.settings` (0001 §4), written by the domain's
     `parseEstimatorSettings`. Estimates use the newest version from the next request on. Old
     surveys keep the version they were priced with.
   - A save names the version it started from. If someone saved a newer one in between, the API
     answers `409` `settings_changed` instead of silently replacing it. An advisory lock serialises
     saves.
   - Each save writes `settings.saved` with the version, in the same transaction. The PEA lookup
     switch is carried over as it was; it is not edited here.
   - A stored version the domain no longer accepts is shown as having no figures, and estimates
     show no price, rather than a wrong price.
7. **Opening a survey in the design program (amended 2026-12-30).**
   - A survey has a button that opens JE's solar design program, which runs on the office computer
     at `http://localhost:8765`. Touch devices do not show it.
   - The link carries the reference code, pin, monthly bill, roof type and daytime use after the
     `#`, so they reach no server and no log. Notes, the address text and identifiers stay out.
   - A job saved in that program is a copy outside this system. Deleting or withdrawing a survey
     here does not remove it, so staff delete the job with the same reference code there too.

## Alternatives considered

### Web LINE Login (OAuth code flow) with a server session

- **Pros:** standard web sign-in. Tokens never sit in page memory.
- **Cons:** a session store, cookies, CSRF protection and a callback route. That is more to build
  and secure for a handful of staff.
- **Why not chosen:** LIFF already gives a verified ID token on desktop and in LINE, and the API
  already verifies those tokens.

### A path inside the customer app

- **Pros:** no new host or LIFF app.
- **Cons:** it breaks 0001 §9's separate origin. A flaw in one page would expose the other.
- **Why not chosen:** origin separation is the cheap, strong boundary.

### Managers enter raw LINE user ids

- **Why not chosen:** nobody can see their own LINE user id in the LINE app, and the raw id is
  personal data the system otherwise never shows.

## Open items (TO VERIFY)

| Item                                                                          | Owner             |
| ----------------------------------------------------------------------------- | ----------------- |
| LIFF ID token lifetime in a desktop browser (how often staff sign in again)   | Claude, at launch |
| DNS record `staff.survey` at Hostatom and the second LIFF app in LINE Console | Founder + Claude  |
