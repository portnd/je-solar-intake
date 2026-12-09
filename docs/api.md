# Survey API v1 (public, used by the LIFF app)

Base URL: `https://api.survey.je.co.th` (local: `http://localhost:8080`). JSON only. Bodies at most
16 KB. CORS allows only the LIFF origin (`https://survey.je.co.th`).

Customer calls carry LINE's ID token from the LIFF SDK: `Authorization: Bearer <liff.getIDToken()>`.
The API verifies it with LINE and keeps only the LINE user id, sealed (ADR 0001 §3).

Errors are `application/problem+json`:

```json
{
  "type": "about:blank",
  "title": "The request is invalid.",
  "status": 400,
  "code": "VALIDATION_FAILED",
  "details": { "field": "location.lat", "reason": "outside Thailand" }
}
```

| Status | `code`                   | When                                                |
| ------ | ------------------------ | --------------------------------------------------- |
| 400    | `VALIDATION_FAILED`      | the body does not match; `details.field` says where |
| 401    | `UNAUTHENTICATED`        | no token, or LINE rejects it (expired)              |
| 429    | `RATE_LIMITED`           | too many calls; `Retry-After` header in seconds     |
| 503    | `DEPENDENCY_UNAVAILABLE` | LINE's verify endpoint or the database is down      |

## GET /v1/survey/config

No token needed (the consent screen shows before anything else).

```json
{
  "consentVersion": "2026-12-09",
  "consentText": ["…", "…", "…"],
  "peaLookupEnabled": false,
  "estimatorAvailable": false,
  "today": "2026-12-09",
  "maxSurveySlots": 3,
  "maxSurveyDaysAhead": 60,
  "business": { "name": "JE Solar", "phone": "0935982979" }
}
```

- `today` is the Bangkok calendar date; survey dates must be after it and at most
  `maxSurveyDaysAhead` days ahead.
- `estimatorAvailable: false` means JE has not set its figures: the app skips the price and says an
  engineer will reply.
- `peaLookupEnabled: false` (v1): the app offers only "bill amount" and "not sure".

## POST /v1/survey/estimate

Token required. A preview: nothing is stored.

```json
{
  "usage": { "kind": "bill_amount", "amountSatang": 250000 },
  "daytimeUse": "some",
  "plannedLoads": ["ev"],
  "batteryInterest": "no"
}
```

- `usage.kind`: `bill_amount` (with `amountSatang`, 100 to 100,000,000), `bill_photo` (the customer
  sends the bill in the LINE chat; nothing is uploaded) or `unsure`. Only `bill_amount` gets an
  estimate; the others get `no_usage`.
- `daytimeUse`: `most` | `some` | `little`. `plannedLoads`: any of `ev`, `air_conditioner`.
- `batteryInterest`: `yes` | `no` | `unsure` (`yes` prices a hybrid system).

Response `200`: `{ "estimate": <Estimate> }`, where `<Estimate>` is either

```json
{
  "kind": "estimate",
  "systemType": "on_grid",
  "watt": 5000,
  "panelCount": 9,
  "demandKwh": 600,
  "daytimeDemandKwh": 300,
  "monthlyProductionKwh": { "low": 573, "high": 701 },
  "monthlySavingSatang": { "low": 162228, "high": 179168 },
  "priceSatang": { "low": 12000000, "high": 14000000 },
  "paybackMonths": { "low": 67, "high": 87 }
}
```

or `{ "kind": "unavailable", "reason": "no_usage" | "no_offer" | "not_configured" }`.

## POST /v1/survey/intakes

Token required. Stores the survey and returns its reference code.

```json
{
  "consentVersion": "2026-12-09",
  "location": { "lat": 18.338188, "lng": 99.542938 },
  "addressNote": "บ้านหลังที่ 2 ซอยวัด",
  "roofType": "metal_sheet",
  "daytimeUse": "some",
  "plannedLoads": [],
  "batteryInterest": "unsure",
  "phase": "single",
  "usage": { "kind": "bill_amount", "amountSatang": 250000 },
  "surveySlots": [{ "date": "2026-12-12", "window": "morning" }],
  "note": null,
  "source": "richmenu"
}
```

- `consentVersion` must equal the config's. `location` inside Thailand, rounded to 6 decimals.
- `roofType`: `tile` | `metal_sheet` | `concrete_deck` | `unsure`. `phase`: `single` | `three` | `unsure`.
- `surveySlots`: 0 to 3, distinct, `window` `morning` | `afternoon`. Empty for a free estimate with no
  visit booked.
- `addressNote` at most 200 characters, `note` at most 500; both optional.
- `source` optional, `^[a-z0-9_-]{1,40}$` (from the LIFF URL's `?src=`).

Response `201`: `{ "referenceCode": "JE-7K3QX", "estimate": <Estimate> }`.

A customer may submit at most 5 surveys a day.

# Staff API v1 (ADR 0003, used by the staff pages)

- **Sign-in.** Every route needs `Authorization: Bearer <LIFF ID token>` from the staff LIFF app,
  verified like the customer token.
- **Allowlist.** The caller must be an active row in `survey.staff`. Otherwise every route except
  `/v1/staff/me` answers `403` with `details.reason` `not_staff`.
- **Roles.** `viewer` reads. `manager` also changes status and staff. A lower role gets `403` with
  `details.reason` `needs_manager`.

## GET /v1/staff/me

The signed-in person:

- `{ "kind": "staff", "id", "label", "role" }`, or
- `{ "kind": "not_staff", "enrolmentCode" }`. The code is 43 base64url characters, sent to a
  manager to be added.

## GET /v1/staff/intakes?status=&before= (viewer)

Newest first, 50 a page.

- `status` is optional, one of the lifecycle statuses. `before` is the previous page's
  `nextCursor`.
- **Response:** `{ "items": [<summary>], "nextCursor": string | null }`.
- A summary has `referenceCode`, `createdAt`, `status`, `usageKind`, `billAmountSatang`,
  `roofType`, `estimate`, `source` and `quoteSatang`. It never has the location, notes or
  identifiers.

## GET /v1/staff/intakes/:reference (viewer)

The summary plus:

- `location`, `addressNote`, `daytimeUse`, `plannedLoads`, `batteryInterest`, `phase`;
- `customerNote`, `staffNote`, `consentVersion`;
- `statusChangedAt` and `statusChangedBy` (the label);
- `history`: `[{ at, action, by, from, to }]`.

Each read writes `intake.viewed`. An unknown or malformed reference is `404`.

## POST /v1/staff/intakes/:reference/status (manager)

- **Body:** `{ "status", "quoteSatang"?, "note"? }`.
- **Moves** follow the domain lifecycle. `quoted` needs `quoteSatang`. `won`, `lost` and
  `withdrawn` are final.
- **Note:** a missing `note` leaves the staff note as it is. `null` or blank clears it. At most
  2000 characters.
- **Response:** the detail. Writes `intake.status_changed` with `from` and `to`.

## Staff members (manager)

- `GET /v1/staff/members` returns `{ "members": [{ id, label, role, active, createdAt }] }`.
- `POST /v1/staff/members` with `{ code, label, role }` answers `201` with the list.
  - The same person twice is `409` `already_staff`.
- `POST /v1/staff/members/:id` with `{ label?, role?, active? }` answers with the member.
  - Changing your own role or access is `403` `cannot_change_own_access`.
  - Leaving no active manager is `409` `last_manager`.

## Estimator settings (manager)

- `GET /v1/staff/settings` returns:
  - `current`: `{ version, savedAt, savedBy, estimator }` or `null` if none saved yet.
    `estimator` is `null` when the stored figures no longer pass the domain's checks.
  - `history`: the latest 20 versions as `{ version, savedAt, savedBy }`, newest first.
- `POST /v1/staff/settings` with `{ basedOnVersion, estimator }` answers `201` `{ version }`.
  - `basedOnVersion` is the version the editor loaded, or `null` for the first.
  - `estimator` has the shape of `EstimatorSettings` (packages/domain `estimator.ts`). Unknown
    keys are refused. Money is in satang, per-kWh rates in centisatang, shares in basis points.
  - A figure the domain refuses is `400` with `details.field`, such as `offers.2.priceMaxSatang`.
  - A newer version saved in between is `409` `settings_changed`.
  - Estimates use the new version from the next request on.

The first manager is added on the server:

`docker compose run --rm api node dist/cli/add-staff-main.js --code <code> --label <name>`
