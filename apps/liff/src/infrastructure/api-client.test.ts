import { describe, expect, it, vi } from 'vitest';
import { BODY, CONFIG, ESTIMATE } from '../test/fixtures.ts';
import { createSurveyApi, parseRetryAfter, type SurveyApiDeps } from './api-client.ts';

const json = (status: number, body: unknown, headers: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });

function setup(
  response: Response | Error,
  token: string | null = 'id-token',
  extra: Partial<SurveyApiDeps> = {},
) {
  const fetch = vi.fn<typeof globalThis.fetch>(() =>
    response instanceof Error ? Promise.reject(response) : Promise.resolve(response),
  );
  const api = createSurveyApi({
    baseUrl: 'https://api.example',
    fetch,
    idToken: () => token,
    ...extra,
  });
  return { api, fetch };
}

describe('getConfig', () => {
  it('calls without a token and returns the checked config', async () => {
    const { api, fetch } = setup(json(200, { ...CONFIG, extra: 'dropped' }));
    await expect(api.getConfig()).resolves.toEqual({ ok: true, value: CONFIG });
    const [url, init] = fetch.mock.calls[0] ?? [];
    expect(url).toBe('https://api.example/v1/survey/config');
    expect(init?.method).toBe('GET');
    expect(init?.credentials).toBe('omit');
    expect(new Headers(init?.headers).has('Authorization')).toBe(false);
  });

  it('treats a response of the wrong shape as unexpected', async () => {
    const { api } = setup(json(200, { ...CONFIG, today: '9 Dec' }));
    await expect(api.getConfig()).resolves.toEqual({
      ok: false,
      error: { kind: 'unexpected', status: 200 },
    });
  });

  it('treats a non-JSON body (a proxy page) as unexpected', async () => {
    const { api } = setup(new Response('<html>', { status: 200 }));
    await expect(api.getConfig()).resolves.toEqual({
      ok: false,
      error: { kind: 'unexpected', status: 200 },
    });
  });
});

describe('estimate', () => {
  it('sends the ID token and the body, and unwraps the estimate', async () => {
    const { api, fetch } = setup(json(200, { estimate: ESTIMATE }));
    const request = {
      usage: { kind: 'unsure' as const },
      daytimeUse: 'most',
      plannedLoads: [],
      batteryInterest: 'no',
    };
    await expect(api.estimate(request)).resolves.toEqual({ ok: true, value: ESTIMATE });
    const [, init] = fetch.mock.calls[0] ?? [];
    const headers = new Headers(init?.headers);
    expect(headers.get('Authorization')).toBe('Bearer id-token');
    expect(headers.get('Content-Type')).toBe('application/json');
    expect(init?.method).toBe('POST');
    expect(init?.body).toBe(JSON.stringify(request));
  });

  it('accepts an unavailable estimate, including reasons the domain does not know', async () => {
    const { api } = setup(
      json(200, { estimate: { kind: 'unavailable', reason: 'not_configured' } }),
    );
    await expect(
      api.estimate({
        usage: { kind: 'unsure' },
        daytimeUse: 'most',
        plannedLoads: [],
        batteryInterest: 'no',
      }),
    ).resolves.toEqual({
      ok: true,
      value: { kind: 'unavailable', reason: 'not_configured' },
    });
  });

  it('does not call without a token', async () => {
    const { api, fetch } = setup(json(200, {}), null);
    await expect(
      api.estimate({
        usage: { kind: 'unsure' },
        daytimeUse: 'most',
        plannedLoads: [],
        batteryInterest: 'no',
      }),
    ).resolves.toEqual({
      ok: false,
      error: { kind: 'unauthenticated' },
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('passes a 4xx failure through', async () => {
    const { api } = setup(json(401, { code: 'UNAUTHENTICATED' }));
    await expect(
      api.estimate({
        usage: { kind: 'unsure' },
        daytimeUse: 'most',
        plannedLoads: [],
        batteryInterest: 'no',
      }),
    ).resolves.toEqual({
      ok: false,
      error: { kind: 'unauthenticated' },
    });
  });
});

describe('submitIntake', () => {
  it('returns the reference code', async () => {
    const { api } = setup(json(201, { referenceCode: 'JE-7K3QX', estimate: ESTIMATE }));
    await expect(api.submitIntake(BODY)).resolves.toEqual({
      ok: true,
      value: { referenceCode: 'JE-7K3QX', estimate: ESTIMATE },
    });
  });

  it('refuses a malformed reference code', async () => {
    const { api } = setup(json(201, { referenceCode: '<b>x</b>', estimate: ESTIMATE }));
    await expect(api.submitIntake(BODY)).resolves.toMatchObject({
      ok: false,
      error: { kind: 'unexpected' },
    });
  });

  it.each([
    [
      json(400, {
        code: 'VALIDATION_FAILED',
        details: { field: 'location.lat', reason: 'outside Thailand' },
      }),
      { kind: 'validation', field: 'location.lat' },
    ],
    [json(400, { code: 'VALIDATION_FAILED' }), { kind: 'validation', field: null }],
    [new Response('bad', { status: 400 }), { kind: 'validation', field: null }],
    [json(401, {}), { kind: 'unauthenticated' }],
    [json(429, {}, { 'Retry-After': '120' }), { kind: 'rate_limited', retryAfterSeconds: 120 }],
    [json(429, {}), { kind: 'rate_limited', retryAfterSeconds: null }],
    [json(503, {}), { kind: 'unavailable' }],
    [json(502, {}), { kind: 'unavailable' }],
    [json(504, {}), { kind: 'unavailable' }],
    [json(500, {}), { kind: 'unexpected', status: 500 }],
  ])('maps an error response to a failure (%#)', async (response, error) => {
    const { api } = setup(response);
    await expect(api.submitIntake(BODY)).resolves.toEqual({ ok: false, error });
  });

  it('maps a network error or timeout to unavailable', async () => {
    const { api } = setup(new TypeError('Failed to fetch'));
    await expect(api.submitIntake(BODY)).resolves.toEqual({
      ok: false,
      error: { kind: 'unavailable' },
    });
  });

  it('gives up after the timeout', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('timeout', 'TimeoutError'));
          });
        }),
    );
    const api = createSurveyApi({
      baseUrl: 'https://api.example',
      fetch,
      idToken: () => 't',
      timeoutMs: 10,
    });
    await expect(api.submitIntake(BODY)).resolves.toEqual({
      ok: false,
      error: { kind: 'unavailable' },
    });
  });
});

describe('parseRetryAfter', () => {
  it('reads seconds and ignores anything else', () => {
    expect(parseRetryAfter('30')).toBe(30);
    expect(parseRetryAfter(' 5 ')).toBe(5);
    expect(parseRetryAfter(null)).toBeNull();
    expect(parseRetryAfter('Wed, 21 Oct 2026 07:28:00 GMT')).toBeNull();
    expect(parseRetryAfter('-1')).toBeNull();
  });
});
