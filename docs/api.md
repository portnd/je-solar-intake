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
