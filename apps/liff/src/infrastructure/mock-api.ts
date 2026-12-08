import {
  CONSENT_VERSION,
  INTAKE_CONSENT_TH,
  parseIntakeSubmission,
  type IntakeSubmissionInput,
} from '@je-solar/domain/contract';

/**
 * A stand-in for the survey API (docs/api.md) for previewing the app with `VITE_LIFF_MOCK=1` in
 * a desktop browser. Like the LIFF mock, only `main.tsx` loads it, behind the build-time mock
 * check, so it is never in a production bundle. Submissions are checked with the real domain
 * parser, so validation errors look like the API's.
 */

export interface MockResponse {
  readonly status: number;
  readonly headers: Readonly<Record<string, string>>;
  readonly body?: unknown;
}

export interface MockRequest {
  readonly method: string;
  readonly path: string;
  readonly authorization: string | undefined;
  readonly body: unknown;
}

export interface MockOptions {
  readonly today: string;
  readonly estimatorAvailable: boolean;
  /** Draws the reference code's five characters. */
  readonly randomCode: () => string;
}

const problem = (status: number, code: string, field?: string): MockResponse => ({
  status,
  headers: { 'Content-Type': 'application/problem+json' },
  body: {
    type: 'about:blank',
    title: code,
    status,
    code,
    ...(field === undefined ? {} : { details: { field, reason: 'invalid' } }),
  },
});

const json = (status: number, body: unknown): MockResponse => ({
  status,
  headers: { 'Content-Type': 'application/json' },
  body,
});

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A plausible estimate from the bill, for the preview only (the real one is the domain's). */
export function mockEstimate(body: unknown): unknown {
  const usage = isRecord(body) && isRecord(body['usage']) ? body['usage'] : undefined;
  const satang = usage?.['amountSatang'];
  if (usage?.['kind'] !== 'bill_amount' || typeof satang !== 'number') {
    return { kind: 'unavailable', reason: 'no_usage' };
  }
  const kwh = Math.round(satang / 450);
  const kw = Math.min(30, Math.max(3, Math.round(kwh / 120)));
  const battery = isRecord(body) && body['batteryInterest'] === 'yes';
  const price = kw * (battery ? 4_200_000 : 2_600_000);
  const saving = Math.round(Math.min(satang * 0.8, kw * 120 * 450));
  return {
    kind: 'estimate',
    systemType: battery ? 'hybrid' : 'on_grid',
    watt: kw * 1000,
    panelCount: Math.ceil((kw * 1000) / 580),
    demandKwh: kwh,
    daytimeDemandKwh: Math.round(kwh / 2),
    monthlyProductionKwh: { low: kw * 110, high: kw * 135 },
    monthlySavingSatang: { low: Math.round(saving * 0.9), high: saving },
    priceSatang: { low: price, high: Math.round(price * 1.15) },
    paybackMonths: {
      low: Math.round(price / saving),
      high: Math.round((price * 1.15) / (saving * 0.9)),
    },
  };
}

export function handleMockRequest(request: MockRequest, options: MockOptions): MockResponse {
  if (request.method === 'GET' && request.path === '/v1/survey/config') {
    return json(200, {
      consentVersion: CONSENT_VERSION,
      consentText: INTAKE_CONSENT_TH,
      peaLookupEnabled: false,
      estimatorAvailable: options.estimatorAvailable,
      today: options.today,
      maxSurveySlots: 3,
      maxSurveyDaysAhead: 60,
      business: { name: 'JE Solar', phone: '0935982979' },
    });
  }
  const route = `${request.method} ${request.path}`;
  if (route !== 'POST /v1/survey/estimate' && route !== 'POST /v1/survey/intakes') {
    return problem(404, 'NOT_FOUND');
  }
  if (request.authorization?.startsWith('Bearer ') !== true) {
    return problem(401, 'UNAUTHENTICATED');
  }
  if (!isRecord(request.body)) return problem(400, 'VALIDATION_FAILED', 'body');
  const estimate = options.estimatorAvailable
    ? mockEstimate(request.body)
    : { kind: 'unavailable', reason: 'not_configured' };
  if (route === 'POST /v1/survey/estimate') return json(200, { estimate });
  let parsed: ReturnType<typeof parseIntakeSubmission>;
  try {
    // The real parser checks every field; a body of the wrong shape throws and reads as invalid.
    parsed = parseIntakeSubmission(request.body as unknown as IntakeSubmissionInput, options.today);
  } catch {
    return problem(400, 'VALIDATION_FAILED', 'body');
  }
  if (!parsed.ok) {
    const field = parsed.error.details?.['field'];
    return problem(400, 'VALIDATION_FAILED', typeof field === 'string' ? field : 'body');
  }
  return json(201, { referenceCode: `JE-${options.randomCode()}`, estimate });
}

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** Today in Bangkok, as the API computes it. */
export function bangkokToday(now: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(now);
}

export type MockFailure = 'config' | 'estimate' | 'submit';

/**
 * A `fetch` that answers the survey API's routes in the page itself, so the preview exercises the
 * real API client (headers, status handling, response checks). `fail` turns a route into a 503
 * to preview the retry screens.
 */
export function createMockFetch(options: {
  readonly estimatorAvailable: boolean;
  readonly fail: ReadonlySet<MockFailure>;
  readonly now: () => Date;
  readonly delayMs: number;
}): typeof fetch {
  return async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const method = init?.method ?? 'GET';
    const headers = new Headers(init?.headers);
    const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    await new Promise((resolve) => setTimeout(resolve, options.delayMs));
    const failing: Readonly<Record<string, MockFailure>> = {
      '/v1/survey/config': 'config',
      '/v1/survey/estimate': 'estimate',
      '/v1/survey/intakes': 'submit',
    };
    const failure = failing[url.pathname];
    const result =
      failure !== undefined && options.fail.has(failure)
        ? problem(503, 'DEPENDENCY_UNAVAILABLE')
        : handleMockRequest(
            {
              method,
              path: url.pathname,
              authorization: headers.get('Authorization') ?? undefined,
              body,
            },
            {
              today: bangkokToday(options.now()),
              estimatorAvailable: options.estimatorAvailable,
              randomCode: () =>
                Array.from(crypto.getRandomValues(new Uint8Array(5)), (byte) =>
                  ALPHABET.charAt(byte & 31),
                ).join(''),
            },
          );
    return new Response(result.body === undefined ? null : JSON.stringify(result.body), {
      status: result.status,
      headers: result.headers,
    });
  };
}
