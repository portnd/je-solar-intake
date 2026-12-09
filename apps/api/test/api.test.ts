import { CONSENT_VERSION, type SettingsId } from '@je-solar/domain';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  SETTINGS,
  asAdmin,
  bearer,
  lineUserId,
  saveSettings,
  settingsReader,
  testApi,
  type TestApi,
} from './support.js';

const ORIGIN = 'https://survey.je.co.th';

const intake = (overrides: Record<string, unknown> = {}) => ({
  consentVersion: CONSENT_VERSION,
  location: { lat: 18.3381884, lng: 99.5429381 },
  addressNote: '  บ้านหลังที่ 2 ซอยวัด  ',
  roofType: 'metal_sheet',
  daytimeUse: 'some',
  plannedLoads: ['ev'],
  batteryInterest: 'unsure',
  phase: 'single',
  usage: { kind: 'bill_amount', amountSatang: 250_000 },
  surveySlots: [
    { date: '2026-12-13', window: 'afternoon' },
    { date: '2026-12-12', window: 'morning' },
  ],
  note: null,
  source: 'richmenu',
  ...overrides,
});

describe('survey API', () => {
  let api: TestApi;
  let settingsId: SettingsId;

  beforeAll(async () => {
    settingsId = (await saveSettings(SETTINGS)) as SettingsId;
    api = await testApi({ settings: settingsReader({ id: settingsId, estimator: SETTINGS }) });
  });
  afterAll(() => api.close());

  describe('GET /v1/survey/config', () => {
    it('is public and describes the start screen', async () => {
      const response = await api.app.inject({ method: 'GET', url: '/v1/survey/config' });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({
        consentVersion: CONSENT_VERSION,
        estimatorAvailable: true,
        peaLookupEnabled: false,
        today: '2026-12-09',
        business: { name: 'JE Solar', phone: '0935982979' },
      });
      expect(response.headers['cache-control']).toBe('no-store');
      expect(response.headers['x-request-id']).toBeTypeOf('string');
      expect(response.headers['content-security-policy']).toContain("default-src 'none'");
    });

    it('answers CORS preflight only for the LIFF origin', async () => {
      const allowed = await api.app.inject({
        method: 'OPTIONS',
        url: '/v1/survey/intakes',
        headers: {
          origin: ORIGIN,
          'access-control-request-method': 'POST',
          'access-control-request-headers': 'authorization,content-type',
        },
      });
      expect(allowed.statusCode).toBe(204);
      expect(allowed.headers['access-control-allow-origin']).toBe(ORIGIN);
      const interim = await api.app.inject({
        method: 'GET',
        url: '/v1/survey/config',
        headers: { origin: 'https://jesurvey.how.co.th' },
      });
      expect(interim.headers['access-control-allow-origin']).toBe('https://jesurvey.how.co.th');
      const other = await api.app.inject({
        method: 'GET',
        url: '/v1/survey/config',
        headers: { origin: 'https://evil.example' },
      });
      expect(other.headers['access-control-allow-origin']).not.toBe('https://evil.example');
    });
  });

  describe('POST /v1/survey/estimate', () => {
    const body = {
      usage: { kind: 'bill_amount', amountSatang: 250_000 },
      daytimeUse: 'some',
      plannedLoads: [],
      batteryInterest: 'no',
    };

    it('needs a LIFF token', async () => {
      const none = await api.app.inject({
        method: 'POST',
        url: '/v1/survey/estimate',
        payload: body,
      });
      expect(none.statusCode).toBe(401);
      expect(none.headers['content-type']).toContain('application/problem+json');
      expect(none.json()).toMatchObject({ code: 'UNAUTHENTICATED' });
      const bad = await api.app.inject({
        method: 'POST',
        url: '/v1/survey/estimate',
        headers: { authorization: 'Bearer forged.token.sig' },
        payload: body,
      });
      expect(bad.statusCode).toBe(401);
    });

    it('returns the estimate ranges', async () => {
      const response = await api.app.inject({
        method: 'POST',
        url: '/v1/survey/estimate',
        headers: { authorization: bearer(lineUserId()) },
        payload: body,
      });
      expect(response.statusCode).toBe(200);
      const { estimate } = response.json<{ estimate: Record<string, unknown> }>();
      expect(estimate).toMatchObject({ kind: 'estimate', systemType: 'on_grid' });
      const price = estimate['priceSatang'] as { low: number; high: number };
      expect(price.low).toBeLessThanOrEqual(price.high);
    });

    it.each([
      ['an unknown key', { ...body, extra: 1 }],
      ['a bad daytime answer', { ...body, daytimeUse: 'always' }],
      ['a fractional bill', { ...body, usage: { kind: 'bill_amount', amountSatang: 1.5 } }],
    ])('is 400 for %s', async (_name, payload) => {
      const response = await api.app.inject({
        method: 'POST',
        url: '/v1/survey/estimate',
        headers: { authorization: bearer(lineUserId()) },
        payload,
      });
      expect(response.statusCode).toBe(400);
      expect(response.json()).toMatchObject({ code: 'VALIDATION_FAILED' });
    });
  });

  describe('POST /v1/survey/intakes', () => {
    it('stores the survey sealed, with its audit event, and returns the code', async () => {
      const user = lineUserId();
      const response = await api.app.inject({
        method: 'POST',
        url: '/v1/survey/intakes',
        headers: { authorization: bearer(user), origin: ORIGIN },
        payload: intake(),
      });
      expect(response.statusCode).toBe(201);
      const { referenceCode, estimate } = response.json<{
        referenceCode: string;
        estimate: { kind: string };
      }>();
      expect(referenceCode).toMatch(/^JE-[0-9A-HJKMNP-TV-Z]{5}$/u);
      expect(estimate.kind).toBe('estimate');
      expect(response.headers['access-control-allow-origin']).toBe(ORIGIN);

      const row = await asAdmin(async (client) => {
        const result = await client.query<Record<string, unknown>>(
          `SELECT i.*, a.action, a.actor_kind, a.details AS audit_details
             FROM survey.intakes i JOIN survey.audit_events a ON a.subject_id = i.id
            WHERE i.reference_code = $1`,
          [referenceCode],
        );
        return result.rows[0];
      });
      expect(row).toMatchObject({
        lat: '18.338188',
        lng: '99.542938',
        address_note: 'บ้านหลังที่ 2 ซอยวัด',
        roof_type: 'metal_sheet',
        planned_loads: ['ev'],
        usage_kind: 'bill_amount',
        bill_amount_satang: '250000',
        source: 'richmenu',
        consent_version: CONSENT_VERSION,
        status: 'new',
        settings_id: settingsId,
        line_user_key_id: 'k1',
        action: 'intake.submitted',
        actor_kind: 'customer',
        audit_details: { usageKind: 'bill_amount', estimate: 'shown', source: 'richmenu' },
      });
      // Slots are sorted by date; the LINE user id is never stored in the clear.
      expect(row?.['survey_slots']).toEqual([
        { date: '2026-12-12', window: 'morning' },
        { date: '2026-12-13', window: 'afternoon' },
      ]);
      expect((row?.['line_user_ciphertext'] as Buffer).includes(Buffer.from(user))).toBe(false);
      expect((row?.['created_at'] as Date).toISOString()).toBe('2026-12-09T03:00:00.000Z');
      expect((row?.['updated_at'] as Date).toISOString()).toBe('2026-12-09T03:00:00.000Z');
    });

    it('accepts a free estimate request with no survey dates', async () => {
      const response = await api.app.inject({
        method: 'POST',
        url: '/v1/survey/intakes',
        headers: { authorization: bearer(lineUserId()), origin: ORIGIN },
        payload: intake({ surveySlots: [] }),
      });
      expect(response.statusCode).toBe(201);
      const { referenceCode } = response.json<{ referenceCode: string }>();
      const row = await asAdmin(async (client) => {
        const result = await client.query<Record<string, unknown>>(
          `SELECT survey_slots FROM survey.intakes WHERE reference_code = $1`,
          [referenceCode],
        );
        return result.rows[0];
      });
      expect(row).toEqual({ survey_slots: [] });
    });

    it('stores a bill sent in the chat as bill_photo, with no amount and no estimate', async () => {
      const response = await api.app.inject({
        method: 'POST',
        url: '/v1/survey/intakes',
        headers: { authorization: bearer(lineUserId()), origin: ORIGIN },
        payload: intake({ usage: { kind: 'bill_photo' } }),
      });
      expect(response.statusCode).toBe(201);
      const { referenceCode, estimate } = response.json<{
        referenceCode: string;
        estimate: { kind: string; reason?: string };
      }>();
      expect(estimate).toEqual({ kind: 'unavailable', reason: 'no_usage' });
      const row = await asAdmin(async (client) => {
        const result = await client.query<Record<string, unknown>>(
          `SELECT usage_kind, bill_amount_satang FROM survey.intakes WHERE reference_code = $1`,
          [referenceCode],
        );
        return result.rows[0];
      });
      expect(row).toEqual({ usage_kind: 'bill_photo', bill_amount_satang: null });
    });

    it('points a 400 at the field the customer must fix', async () => {
      const response = await api.app.inject({
        method: 'POST',
        url: '/v1/survey/intakes',
        headers: { authorization: bearer(lineUserId()) },
        payload: intake({ location: { lat: 13.7, lng: 120.9 } }),
      });
      expect(response.statusCode).toBe(400);
      expect(response.json()).toMatchObject({
        code: 'VALIDATION_FAILED',
        details: { field: 'location', reason: 'must be in Thailand' },
      });
    });

    it('names the schema field for a malformed body', async () => {
      const response = await api.app.inject({
        method: 'POST',
        url: '/v1/survey/intakes',
        headers: { authorization: bearer(lineUserId()) },
        payload: intake({ roofType: 'straw' }),
      });
      expect(response.statusCode).toBe(400);
      expect(response.json()).toMatchObject({ details: { field: 'roofType' } });
    });

    it('limits a customer to five surveys a Bangkok day', async () => {
      const user = lineUserId();
      const send = () =>
        api.app.inject({
          method: 'POST',
          url: '/v1/survey/intakes',
          headers: { authorization: bearer(user) },
          payload: intake(),
        });
      // Concurrent taps: the per-customer lock keeps the count exact.
      const first = await Promise.all(Array.from({ length: 7 }, send));
      expect(first.map((r) => r.statusCode).sort((a, b) => a - b)).toEqual([
        201, 201, 201, 201, 201, 429, 429,
      ]);
      const limited = first.find((r) => r.statusCode === 429);
      expect(limited?.json()).toMatchObject({
        code: 'RATE_LIMITED',
        details: { reason: 'daily_limit' },
      });
      expect(limited?.headers['retry-after']).toBe(String(14 * 3600));

      // A new Bangkok day (17:00 UTC) opens the limit again.
      api.clock.set('2026-12-09T17:00:00Z');
      try {
        expect((await send()).statusCode).toBe(201);
      } finally {
        api.clock.set('2026-12-09T03:00:00Z');
      }
    });

    it('refuses a body over 16 KB', async () => {
      const response = await api.app.inject({
        method: 'POST',
        url: '/v1/survey/intakes',
        headers: { authorization: bearer(lineUserId()), 'content-type': 'application/json' },
        payload: JSON.stringify(intake({ note: 'x'.repeat(17_000) })),
      });
      expect(response.statusCode).toBe(413);
      expect(response.json()).toMatchObject({ code: 'VALIDATION_FAILED' });
    });
  });

  it('is a problem document for an unknown route', async () => {
    const response = await api.app.inject({ method: 'GET', url: '/v1/nope' });
    expect(response.statusCode).toBe(404);
    expect(response.json()).toMatchObject({ code: 'NOT_FOUND' });
  });

  it('reports liveness and readiness', async () => {
    expect((await api.app.inject({ method: 'GET', url: '/health/live' })).json()).toEqual({
      status: 'ok',
    });
    expect((await api.app.inject({ method: 'GET', url: '/health/ready' })).statusCode).toBe(200);
  });
});

describe('API limits and probes', () => {
  it('rate-limits per IP with Retry-After, behind one proxy hop', async () => {
    const api = await testApi({ rateLimitPerMinute: 2 });
    try {
      const call = (ip: string) =>
        api.app.inject({
          method: 'GET',
          url: '/v1/survey/config',
          headers: { 'x-forwarded-for': ip },
        });
      expect((await call('203.0.113.1')).statusCode).toBe(200);
      expect((await call('203.0.113.1')).statusCode).toBe(200);
      const limited = await call('203.0.113.1');
      expect(limited.statusCode).toBe(429);
      expect(limited.json()).toMatchObject({ code: 'RATE_LIMITED' });
      expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
      // Another client behind the same proxy has its own budget.
      expect((await call('203.0.113.2')).statusCode).toBe(200);
    } finally {
      await api.close();
    }
  });

  it('reports not ready when the database is unreachable', async () => {
    const api = await testApi({ readiness: { isReady: () => Promise.resolve(false) } });
    try {
      const response = await api.app.inject({ method: 'GET', url: '/health/ready' });
      expect(response.statusCode).toBe(503);
      expect(response.json()).toEqual({ status: 'unavailable' });
    } finally {
      await api.close();
    }
  });

  it('refuses to start when a route forgets its access policy', async () => {
    const api = await testApi();
    try {
      expect(() => api.app.get('/oops', () => 'x')).toThrow(/must declare config.auth/);
    } finally {
      await api.close();
    }
  });

  it('turns an unexpected failure into a bare 500', async () => {
    const api = await testApi({
      settings: { active: () => Promise.reject(new Error('db exploded at 10.0.0.5')) },
    });
    try {
      const response = await api.app.inject({ method: 'GET', url: '/v1/survey/config' });
      expect(response.statusCode).toBe(500);
      expect(response.body).not.toContain('10.0.0.5');
      expect(response.json()).toMatchObject({ code: 'INTERNAL' });
    } finally {
      await api.close();
    }
  });
});
