import { CONSENT_VERSION } from '@je-solar/domain/contract';
import { describe, expect, it } from 'vitest';
import { BODY } from '../test/fixtures.ts';
import { createSurveyApi } from './api-client.ts';
import { bangkokToday, createMockFetch, handleMockRequest, mockEstimate } from './mock-api.ts';

const OPTIONS = { today: '2026-12-09', estimatorAvailable: true, randomCode: () => '7K3QX' };
const auth = 'Bearer mock';

describe('handleMockRequest', () => {
  it('serves the config with the current consent version', () => {
    const response = handleMockRequest(
      { method: 'GET', path: '/v1/survey/config', authorization: undefined, body: undefined },
      OPTIONS,
    );
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      consentVersion: CONSENT_VERSION,
      today: '2026-12-09',
      estimatorAvailable: true,
    });
  });

  it('answers unknown routes with 404 and missing tokens with 401', () => {
    expect(
      handleMockRequest(
        { method: 'GET', path: '/nope', authorization: auth, body: undefined },
        OPTIONS,
      ).status,
    ).toBe(404);
    expect(
      handleMockRequest(
        { method: 'POST', path: '/v1/survey/estimate', authorization: undefined, body: {} },
        OPTIONS,
      ).status,
    ).toBe(401);
    expect(
      handleMockRequest(
        { method: 'POST', path: '/v1/survey/estimate', authorization: auth, body: 'x' },
        OPTIONS,
      ).status,
    ).toBe(400);
  });

  it('estimates from the bill and says no_usage without one', () => {
    expect(mockEstimate({ usage: { kind: 'unsure' } })).toEqual({
      kind: 'unavailable',
      reason: 'no_usage',
    });
    expect(
      mockEstimate({
        usage: { kind: 'bill_amount', amountSatang: 320_000 },
        batteryInterest: 'yes',
      }),
    ).toMatchObject({
      kind: 'estimate',
      systemType: 'hybrid',
    });
    expect(mockEstimate(null)).toEqual({ kind: 'unavailable', reason: 'no_usage' });
  });

  it('says not_configured when the estimator is off', () => {
    const response = handleMockRequest(
      {
        method: 'POST',
        path: '/v1/survey/estimate',
        authorization: auth,
        body: { usage: { kind: 'unsure' } },
      },
      { ...OPTIONS, estimatorAvailable: false },
    );
    expect(response.body).toEqual({ estimate: { kind: 'unavailable', reason: 'not_configured' } });
  });

  it('checks submissions with the real domain parser', () => {
    const created = handleMockRequest(
      { method: 'POST', path: '/v1/survey/intakes', authorization: auth, body: BODY },
      OPTIONS,
    );
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ referenceCode: 'JE-7K3QX' });
    const invalid = handleMockRequest(
      {
        method: 'POST',
        path: '/v1/survey/intakes',
        authorization: auth,
        body: { ...BODY, roofType: 'straw' },
      },
      OPTIONS,
    );
    expect(invalid).toMatchObject({ status: 400, body: { details: { field: 'roofType' } } });
    const malformed = handleMockRequest(
      {
        method: 'POST',
        path: '/v1/survey/intakes',
        authorization: auth,
        body: { consentVersion: CONSENT_VERSION },
      },
      OPTIONS,
    );
    expect(malformed).toMatchObject({ status: 400, body: { details: { field: 'body' } } });
  });

  it('computes the Bangkok date', () => {
    expect(bangkokToday(new Date('2026-12-09T18:00:00Z'))).toBe('2026-12-10');
    expect(bangkokToday(new Date('2026-12-09T16:00:00Z'))).toBe('2026-12-09');
  });
});

describe('createMockFetch', () => {
  const fetch = (fail: ('config' | 'estimate' | 'submit')[] = []) =>
    createMockFetch({
      estimatorAvailable: true,
      fail: new Set(fail),
      now: () => new Date('2026-12-09T03:00:00Z'),
      delayMs: 0,
    });

  it('drives the real API client end to end', async () => {
    const api = createSurveyApi({
      baseUrl: 'http://localhost:5173',
      fetch: fetch(),
      idToken: () => 'mock',
    });
    const config = await api.getConfig();
    expect(config).toMatchObject({ ok: true, value: { today: '2026-12-09' } });
    await expect(api.submitIntake(BODY)).resolves.toMatchObject({
      ok: true,
      value: { referenceCode: expect.stringMatching(/^JE-/u) as unknown },
    });
  });

  it('turns chosen routes into 503s', async () => {
    const api = createSurveyApi({
      baseUrl: 'http://localhost:5173',
      fetch: fetch(['config']),
      idToken: () => 'mock',
    });
    await expect(api.getConfig()).resolves.toEqual({ ok: false, error: { kind: 'unavailable' } });
  });

  it('accepts a Request object', async () => {
    const response = await fetch()(new Request('http://localhost/v1/survey/config'));
    expect(response.status).toBe(200);
  });
});
