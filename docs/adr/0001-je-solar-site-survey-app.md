# 0001. JE Solar site-survey app: a standalone app JE owns, opened from its LINE OA

- **Status:** Accepted
- **Date:** 2026-12-09
- **Deciders:** Founder (sole decision-maker), Claude
- **Related:** [ENGINEERING_STANDARDS](../ENGINEERING_STANDARDS.md); Agency OS ADR 0051 (brand
  apps live outside Agency OS), Agency OS ADR 0032 §5 (the customer-data sealing scheme reused
  here).

## Context

JE Solar (บริษัท จีรวรินทร์ เอ็นจิเนียริ่ง จำกัด) sells rooftop solar in Lampang, Chiang Mai,
Lamphun, Phrae and Phayao. A sale starts with a site survey. Before visiting, the engineer needs four
things: where the house is, what the roof looks like, how much electricity the home uses, and how the
household uses it during the day. Today the engineer collects these in a long LINE chat.

The founder wants a button in JE's LINE Official Account (OA, @463mykfm) rich menu that opens an app.
The app collects this information in about two minutes and shows the customer a preliminary price at
once.

The first design put this app inside Agency OS as a module. On 2026-12-09 the founder decided that
**it is JE's app, not the agency's**. The customers, their homes, their PEA account numbers and the
pricing figures all belong to JE. If JE stops working with the agency, JE must keep the app and its
data, working, without unpicking them from the agency platform. Agency OS records the boundary in its
own ADR 0051; this ADR is the app's design.

Forces:

- **Where customers already are.** The OA and its rich menu are live. Rich menu tile A
  ("นัดสำรวจหน้างานฟรี") currently sends a text message. A LIFF app opens inside LINE with no install.
  It can identify the customer through LINE Login and send a message into the OA chat for the
  customer.
- **Usage data.** All five provinces are in PEA's area, so MEA is out of scope.
  - PEA's public "Electricity Bill History" page shows up to 6 months of usage for a Contract Account
    (CA) number and a PEA number, with no login (read 2026-12-09:
    https://www.pea.co.th/en/our-services/bill-history).
  - PEA publishes **no API**. The page calls an endpoint that can change or close at any time, and
    its terms of use are unknown.
- **Roof data.** The Google Solar API has had BASE-quality coverage for residential areas in Thailand
  since 2026-03-25. Coverage of Lampang itself is unknown. Roof modelling is Phase 2.
- **An honest number.** The price is a promise made under JE's name. The estimate must come only from
  figures that JE's engineers set. With nothing set, the app collects the survey and says an engineer
  will reply, with no number.
- **Personal data.** The survey holds a home location, a LINE identity, electricity usage and a CA
  number. PDPA requires consent, minimisation and retention. JE is the data controller. The agency
  builds and runs the app for JE as a processor.
- **One developer.** The agency's founder builds and runs this alone, next to Agency OS. The app must
  be small to run, and it uses the same stack and quality gates, so nothing is learnt twice.

## Decision

### 1. A standalone app with its own repository, database and deployment

- **Repository.** This repository holds all of the app: the domain, the API, the LIFF app,
  migrations and CI. The founder holds it (decided 2026-12-09) and it is public.
- **Database.** A PostgreSQL instance of its own (its own container and volume). It is never a schema
  in the Agency OS database or a database on the Agency OS PostgreSQL server.
- **Hosting (decided 2026-12-09).** The founder holds the hosting too. The app runs on the agency's
  stage 0 server (Agency OS ADR 0026), next to Agency OS but not inside it:
  - a separate Docker Compose project (`je-solar-intake`) in its own directory, with its own
    internal network, volumes, `.env` and images;
  - only the containers Caddy proxies join the shared Caddy network, under `je-solar-*` aliases
    (never a bare name such as `postgres`), so they never resolve another project's container;
  - its own deploy workflow, `production` environment and SSH key. On the server, that key can run
    only this app's deploy gatekeeper, which checks health and rolls back by itself.
  - The founder ordered this deploy. It happens once there is something to run (PR 2 onwards).
- **Agency OS's rules do not bind this app (founder, 2026-12-09).** Agency OS's stage 0 README
  allows only fictional data on the server until its own hardening checklist is done. That gate is
  Agency OS's, not this app's, and this app may hold real customer data from its launch. The
  founder accepted the residual risk of the shared server (other projects on the host, an OS past
  security support). The app protects its own data instead:
  - the LINE user id and the CA and PEA numbers are sealed by the application (§3, §5), so a copy
    of the database or a disk does not reveal them;
  - its PostgreSQL publishes no port on the host and joins no shared network;
  - a nightly encrypted dump of its own database is kept on the server's disk, outside the
    database volume, for 14 days, and a restore is tested before launch;
  - secrets live only in its own `.env` (mode 600), never in the image or the repository.
- **No added cost (founder, 2026-12-09).** The app uses only the existing server and accounts: no
  object storage, managed database or other paid service. So the backup stays on the same server.
  It covers a bad migration, a bug that damages data or a mistaken change, but not the loss of the
  droplet itself. The founder accepted that risk. A copy off the server, at no cost, can be added
  later without changing the app.
- **Hostnames.** `survey.je.co.th` (the LIFF app) and `api.survey.je.co.th` point to the droplet.
  _Amended 2026-12-09:_ the `je.co.th` zone turned out to be served by JE's web host (Hostatom), not
  the DigitalOcean account, so the app first ran on interim `how.co.th` hosts and moved to the
  je.co.th names once the A records were added at Hostatom. Caddy knew the names before DNS did.
- **Single brand.** The app serves one business, so there is no `tenant_id` or brand column. The
  application connects with its own role, which owns no tables, has no DELETE grant (except for the
  retention job, §10) and cannot change the schema.

### 2. Same stack and layers as Agency OS, minus the multi-tenant machinery

- **Packages and apps.** It is a pnpm and Turborepo workspace on Node 24 LTS and TypeScript (strict):
  - `packages/kernel`: Result, the error catalog, branded ids, Clock and UUIDv7, copied from Agency
    OS so the app depends on nothing of the agency's;
  - `packages/domain`: the pure domain, with a dependency-free `./contract` subpath;
  - `apps/api`: Fastify with Zod and OpenAPI;
  - `apps/liff`: Next.js;
  - `apps/api/migrations`: SQL-first, forward-only migrations linted by Squawk, with Kysely types
    generated from them.
- **Layers.** They are hexagonal (domain → application → infrastructure → interface).
  dependency-cruiser enforces the dependency rule. The domain has no I/O, clock or randomness.
- **Tests.** Vitest runs them, with 95% coverage for the domain, fast-check property tests and a
  Stryker mutation score of at least 80. Database tests run on real PostgreSQL with Testcontainers.
- **CI.** The gates are format, lint, depcruise, types, coverage and build, plus gitleaks, OSV,
  Semgrep and CodeQL. Actions are pinned to commit SHAs. The supply-chain policy (a 3-day release
  age, no exotic sub-dependencies) is the same as Agency OS.

### 3. Who the customer is: the LIFF ID token, verified on the server

- **Verification.** The LIFF app sends LINE's ID token with each call. The API verifies it with
  LINE's verify endpoint, requires `aud` to equal the LINE Login channel id and `exp` to be in the
  future, and keeps only `sub`, the LINE user id. It never stores a LINE access token.
- **Sealing.** The user id is sealed with AES-256-GCM. The additional authenticated data names the
  intake, so a ciphertext copied to another row fails to open. Keys come from config in the
  `id:base64` form, with an active key id for rotation. An HMAC of the user id serves rate limits
  and "your previous survey".
- **Minimisation.** The display name, picture and email are not requested.
- **Limits.** Public routes are rate-limited per IP and per LINE user HMAC. Bodies are limited to
  16 KB, and validation uses strict Zod.

### 4. The estimator: pure, configured by JE, ranges not promises

`estimate(input, settings)` is pure and property-tested (`packages/domain`).

Its inputs:

- average monthly kWh, from PEA months or from the bill amount converted with the tariff;
- a daytime-use share from the household answers;
- the planned extra loads (EV, air conditioner).

JE's settings are versioned and append-only. They hold:

- yield;
- yield variation;
- panel watt;
- the systems offered, each with its type, size and price in satang;
- the daytime shares;
- the kWh added by each planned load;
- the tariff (service charge, progressive tiers, Ft, VAT);
- the export rate.

**TO VERIFY** with JE's engineers: every figure. None are hard-coded.

It returns:

- the offered system closest to daytime demand;
- the panel count;
- monthly production;
- the monthly saving and payback, as ranges;
- the price.

All money is integer satang. The result is labelled "ประเมินเบื้องต้น", and an engineer confirms it
after the survey. With no usage or no offer, the estimate is `unavailable` and the app shows the
reply promise instead. The survey stores a snapshot of the result and the settings version it used.

### 5. PEA usage lookup: opt-in, asynchronous, fail closed

- **Consent and gate.** The customer ticks a separate consent before any lookup. The feature is off
  until the founder turns it on in settings.
- **Adapter.** The adapter calls the endpoint behind PEA's public bill-history page with the CA and
  PEA numbers the customer types. It validates the response with Zod. Contract tests use recorded
  fixtures.
- **Execution.** Nothing calls PEA inside a request.
  - A lookup is a row in `usage_lookups`. A worker in the API process claims pending rows with
    `FOR UPDATE SKIP LOCKED`, calls PEA with a 10-second timeout and retries twice with backoff.
  - The LIFF app polls the status.
  - This is a deliberate deviation from ENGINEERING_STANDARDS §7 (Temporal). One kind of short job at
    survey volume does not justify running a Temporal cluster for this app. Revisit if a second
    kind of background work appears.
- **Failure.** Any failure (timeout, changed response, no data, feature off) falls back to the
  customer's bill amount. A survey never fails because of PEA.
- **Retention of the numbers.** The CA and PEA numbers stay sealed, because the engineer needs the
  CA for PEA permit paperwork after a sale.
- **TO VERIFY** (owner: founder): PEA's terms for the page, and a request to PEA for official access.
  If PEA objects, the gate stays off and the fallback is the product.

### 6. Bill photos stay in the LINE chat (Phase 1)

There is no photo upload. The last step offers to send the bill in the chat: it closes the LIFF
window, and the customer sends the photo in the OA chat, where engineers already work. Storage,
scanning and retention for uploads need their own ADR.

_Amended 2026-12-09 (founder):_ the usage step offers "send the bill photo in the chat" as one of
its answers, next to a bill slider (500 to 20,000 baht, with a box for any amount) and "not sure".
The intake records only `usage_kind = 'bill_photo'` with no amount, so there is no estimate. The
chat summary says a photo is coming, and the done screen's button takes the customer back to the chat
to send it. The photo stays in LINE; the server still stores no files.

_Amended 2026-12-30 (founder):_ after sending, the done screen shows by example which photos make the
price more accurate: the consumer unit up close, and the same unit from further back with the wall
around it (plus the bill, when chosen). They are optional, go in the LINE chat, and the screen says
not to unscrew or remove the cover. The chat summary lists them too, so the request is still visible
after the app closes. The drawings are generic; no customer's photo is used.

_Amended 2026-12-30 (founder, after trying it on a phone):_ the bill is picked in two touches: tap one
of six ranges, then adjust with a slider that covers only that range and starts in its middle. The
box for any amount stays. One even 500 to 20,000 baht scale put most home bills at the slider's left
edge, and twelve fixed amounts (tried the same day) left nothing to adjust.

_Amended 2026-12-30 (founder):_ after the summary, the app posts a second message from the customer:
a Flex card with two URI buttons that open LINE's camera and album. LINE opens those links only from
a chat, not from a LIFF page, and only on a phone, so the buttons live in the chat; there they also
serve customers who send the photos later. The last step says the card will be sent. If LINE refuses the card, the summary still stands and the customer
sends photos with the chat's own camera icon. It needs no
Messaging API and no paid messages. TO VERIFY on a phone: that the camera button works from a card.

### 7. The map: Leaflet and OpenStreetMap with a fixed-centre pin

_Amended 2026-12-09: the founder allows no new paid service, and Google Maps needs a billing
account. The map is Leaflet over OpenStreetMap tiles (free, with attribution, within OSM's tile
policy for light use). There is no satellite layer and no address search._

The pin stays fixed in the centre of the map, and the customer moves the map until the house is
under it. The app also offers optional browser geolocation and a free-text address note. Coordinates
are rounded to 6 decimals and must fall inside Thailand's bounding box.

### 8. The LIFF app: `apps/liff`, its own origin

- **Stack and origin.** A Vite + React single-page app on its own origin, served by nginx. It has
  no inline scripts, so its CSP allows only its own scripts, LINE's endpoints, the OSM tiles and the
  API (_amended 2026-12-09: Next.js's static export needs inline scripts_).
- **Data and language.** It holds no secrets, and all text is Thai.
- **Steps:** consent → house pin → roof type → electricity (PEA lookup or bill amount) → household
  answers → estimate → preferred survey dates (morning or afternoon, at most three, within 60 days)
  → confirmation with the reference code.
  - _Amended 2026-12-09 (founder): the free offer is the estimate, not the site visit._ A visit
    costs JE a drive, and few free visits became sales. So the estimate step offers "send to the
    engineer for a free estimate", which goes straight to confirmation with no survey dates, and
    "book a site visit", which goes to the dates step. The chat summary says which one the
    customer asked for. The app does not say whether a visit is free: that is JE's decision. The
    domain and the database already allowed zero dates; the HTTP schema still required one and was
    fixed in PR 12. The instant number still needs JE's estimator figures (§4); without them the
    engineer replies in the chat.
  - _Amended again 2026-12-09 (founder): the app books no visit at all._ The engineer and the
    customer talk in the chat until they agree to work together, and only then arrange a site
    visit. The dates step and the "book a site visit" button are removed. The estimate step goes
    straight to confirmation and also holds the optional note to the engineer. The app always sends
    `surveySlots: []`. The API keeps accepting 0 to 3 dates, and the column is kept, so older
    clients and stored surveys still work. Dropping them from the contract is a later clean-up.

  - _Amended 2026-12-30 (founder): as few taps and questions as possible._ The customer steps are
    now consent → house pin → home → estimate and send. Roof, bill, daytime use and the optional
    extras (battery, EV, more air conditioning) share the home step, and the bill slider is open
    from the start. The confirm step is gone: the estimate step says a summary will be sent from
    the customer's LINE account and lets them open the exact text first. The electrical phase is
    no longer asked, because counting wires at the meter is hard; the app sends `phase: 'unsure'`
    and the engineer reads it from the board photo (§6). An unticked battery is sent as `unsure`,
    never as "no". The API contract and the stored values are unchanged.

  - _Amended 2026-12-30 (founder, after trying it on a phone):_ the optional extras are no longer
    asked. They made customers hesitate near the end, and those who want more equipment say so
    themselves in the note or the chat. The app sends `plannedLoads: []` and
    `batteryInterest: 'unsure'`, the chat summary leaves both lines out, and the staff page shows an
    empty list as "not stated" rather than "none".

### 9. Telling the engineer, and the staff side

- **The chat message.** On submit, `liff.sendMessages` (scope `chat_message.write`) posts a
  summary from the customer into the OA chat. The summary carries the reference code (such as
  `JE-7K3QX`) and never a CA number. The engineer sees it in LINE OA Manager and can match the chat
  to the survey.
  - _Amended 2026-12-09:_ until the staff pages ship (§12 step 5), this message is how staff
    receive a survey. It holds every answer, the survey dates and a map link to the pin. The customer
    sees the exact text on the confirm screen before sending it.
- **Staff pages.** JE's staff sign in with LINE Login. Their LINE user ids are on an allowlist in the
  database with a role: `viewer` reads surveys, and `manager` changes status and settings. There is
  no separate identity provider to run.
  - The staff pages are on a separate origin from the customer app.
  - Every read of personal data and every change writes an audit event in the same transaction.
- **Lifecycle.** A survey moves `new → contacted → survey_scheduled → surveyed → quoted → won |
lost`. `withdrawn` is for the customer's request. A quote carries its amount, and `won` keeps it.

### 10. Consent, catalog and retention

- **Consent.** The consent text is versioned in the contract, and each survey stores the version
  and the time it was given. A separate consent covers the PEA lookup. **TO VERIFY**: the founder
  and JE approve the wording.
  - _Amended 2026-12-09 (founder):_ the line "we will not sell or share this data, and will delete
    it within 12 months if no quote is made" read as alarming, so version `2026-12-09.2` drops it.
    A version is a date with an optional `.N` same-day revision. Claude advised that PDPA §23
    expects the retention period to be stated; the founder chose to remove it. The retention rule
    itself is unchanged.
- **Data catalog.** `docs/data-catalog.md` lists every personal-data column, with its purpose and
  retention.
- **Retention (TO VERIFY before launch).** The proposal: surveys that never reach `quoted` are
  deleted 12 months after their last change. The deletion job and its grant ship before the public
  launch.
- **Processor terms.** **TO VERIFY**: a data processing agreement between JE and the agency.

### 11. What Agency OS gets: a lead summary, nothing more

The agency needs to measure what its marketing brings JE. The app exposes a read-only export,
authenticated by a token JE can revoke. Each row has:

- the reference code;
- the submit date;
- the district and province (never the pin);
- the status;
- the estimate's system size;
- the UTM or source the LIFF URL carried.

It never includes the LINE id, the location, the CA or PEA numbers, answers or notes. Agency OS reads
it through a data connection, in its own PR.

### 12. Rollout

_Amended 2026-12-09:_ the founder ordered the customer flow live in rich menu tile A on 2026-12-09.
It runs without the PEA lookup (§5, off in v1) and without the staff pages (§9). Without JE's
figures, the estimate step says an engineer will reply instead of showing a price. The consent text,
retention and processor terms remain **TO VERIFY**. Backups are a nightly encrypted dump kept on the
same server for 14 days (`deploy/README.md`).

The work ships in small PRs, each with its tests:

1. this repository: the kernel, the domain, ADR and CI;
2. the database, the API skeleton, settings and staff allowlist;
3. LIFF verification, the public routes and the PEA worker;
4. `apps/liff`;
5. the staff pages and the Agency OS export.

The app goes live for customers after these steps:

- JE's figures are set.
- The founder approves the consent and retention text.
- The app's nightly backup runs and a restore has been tested (§1).
- Rich menu tile A changes from text to the LIFF URL.

## Alternatives considered

### A module inside Agency OS (the first design)

- **Pros:** reuses Agency OS's auth, audit, outbox, RLS and Console. One system to run.
- **Cons:** JE's customers and pricing would live on the agency's platform. Handing the app over
  would mean extracting code and data. The solar-specific logic would sit in a platform meant to
  serve every client.
- **Why not chosen:** the founder decided on 2026-12-09 that a brand's own customer app belongs to
  the brand.

### A form tool (Google Forms, Typeform) linked from the rich menu

- **Pros:** live in an hour.
- **Cons:** no map pin, no PEA lookup and no instant estimate. It has no consent record or audit.
- **Why not chosen:** it misses the purpose. The engineer gets the same incomplete chat, only in a
  spreadsheet.

### Temporal for the PEA lookup

- **Pros:** the Agency OS standard, with durable retries and visibility.
- **Cons:** a cluster to run and pay for, for one short job.
- **Why not chosen:** a Postgres-claimed job gives the same safety at this volume (§5).

### A LINE MINI App

- **Pros:** listed in LINE, and it opens without adding the OA as a friend.
- **Cons:** it needs LINE's review and has extra requirements.
- **Why not chosen:** LIFF ships first. The same code moves to a MINI App when JE wants a listing.

## Consequences

### Positive

- JE owns a working app and its data, and can take both.
- The engineer gets location, roof type, six months of usage and household answers before the first
  call. The customer sees a number in about two minutes.
- Every figure behind the number belongs to JE and is versioned, so an old estimate can be explained.

### Negative

- A second system to run: CI minutes, dependency updates, a database, backups and a deploy.
- Kernel code is copied from Agency OS, so fixes are applied twice.
- The PEA lookup depends on an undocumented endpoint, so the fallback carries the product.

### Risks and follow-ups

| Item                                                                           | Owner            | When                    |
| ------------------------------------------------------------------------------ | ---------------- | ----------------------- |
| JE's estimator figures (yield, panel watt, systems and prices, tariff, shares) | Founder + JE     | before go-live          |
| PEA's terms for the bill-history page; ask PEA for official access             | Founder          | before enabling lookup  |
| LINE Developers: a LINE Login channel and LIFF app under JE's provider         | Founder + Claude | before PR 3 is deployed |
| Consent text, 12-month retention for unquoted surveys, data processing terms   | Founder + JE     | before go-live          |
| Solar API coverage of Lampang (Phase 2: roof outline and panel layout)         | Claude           | Phase 2                 |
