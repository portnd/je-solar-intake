import { describe, expect, it, vi } from 'vitest';
import { DETAIL, ENROLMENT_CODE, ESTIMATOR, MANAGER, MEMBERS, SUMMARY } from '../test/fixtures.ts';
import { createStaffApi, parseRetryAfter, type StaffApiDeps } from './api-client.ts';

const json = (status: number, body: unknown, headers: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });

const problem = (status: number, details?: { field?: string; reason?: string }): Response =>
  json(status, { type: 'about:blank', title: 'x', status, code: 'X', requestId: 'r', details });

const CURSOR = '01936b2e-0000-7000-8000-0000000000aa';

function setup(
  response: Response | Error,
  token: string | null = 'id-token',
  extra: Partial<StaffApiDeps> = {},
) {
  const fetch = vi.fn<typeof globalThis.fetch>(() =>
    response instanceof Error ? Promise.reject(response) : Promise.resolve(response),
  );
  const api = createStaffApi({
    baseUrl: 'https://api.example',
    fetch,
    idToken: () => token,
    ...extra,
  });
  const request = () => {
    const [url, init] = fetch.mock.calls[0] ?? [];
    return { url, init, headers: new Headers(init?.headers) };
  };
  return { api, fetch, request };
}

describe('me', () => {
  it('sends the ID token as a bearer token, without cookies', async () => {
    const { api, request } = setup(json(200, MANAGER));
    await expect(api.me()).resolves.toEqual({ ok: true, value: MANAGER });
    const { url, init, headers } = request();
    expect(url).toBe('https://api.example/v1/staff/me');
    expect(init?.method).toBe('GET');
    expect(init?.credentials).toBe('omit');
    expect(headers.get('Authorization')).toBe('Bearer id-token');
    expect(headers.has('Content-Type')).toBe(false);
  });

  it('reads the enrolment code of someone not on the list', async () => {
    const { api } = setup(json(200, { kind: 'not_staff', enrolmentCode: ENROLMENT_CODE }));
    await expect(api.me()).resolves.toEqual({
      ok: true,
      value: { kind: 'not_staff', enrolmentCode: ENROLMENT_CODE },
    });
  });

  it('refuses a malformed enrolment code', async () => {
    const { api } = setup(json(200, { kind: 'not_staff', enrolmentCode: '<b>x</b>' }));
    await expect(api.me()).resolves.toEqual({
      ok: false,
      error: { kind: 'unexpected', status: 200 },
    });
  });

  it('does not call without a token', async () => {
    for (const token of [null, '']) {
      const { api, fetch } = setup(json(200, MANAGER), token);
      await expect(api.me()).resolves.toEqual({ ok: false, error: { kind: 'unauthenticated' } });
      expect(fetch).not.toHaveBeenCalled();
    }
  });
});

describe('listIntakes', () => {
  it('asks for the first page with no query', async () => {
    const { api, request } = setup(json(200, { items: [SUMMARY], nextCursor: CURSOR }));
    await expect(api.listIntakes({})).resolves.toEqual({
      ok: true,
      value: { items: [SUMMARY], nextCursor: CURSOR },
    });
    expect(request().url).toBe('https://api.example/v1/staff/intakes');
  });

  it('passes the status filter and the cursor', async () => {
    const { api, request } = setup(json(200, { items: [], nextCursor: null }));
    await api.listIntakes({ status: 'quoted', before: CURSOR });
    expect(request().url).toBe(
      `https://api.example/v1/staff/intakes?status=quoted&before=${CURSOR}`,
    );
  });

  it('drops unknown keys and refuses a bad cursor', async () => {
    const { api } = setup(json(200, { items: [{ ...SUMMARY, lat: 1 }], nextCursor: null }));
    await expect(api.listIntakes({})).resolves.toEqual({
      ok: true,
      value: { items: [SUMMARY], nextCursor: null },
    });
    const bad = setup(json(200, { items: [], nextCursor: '../x' }));
    await expect(bad.api.listIntakes({})).resolves.toMatchObject({
      ok: false,
      error: { kind: 'unexpected' },
    });
  });
});

describe('getIntake and changeStatus', () => {
  it('opens a survey by its encoded reference', async () => {
    const { api, request } = setup(json(200, DETAIL));
    await expect(api.getIntake('JE-7K3QX')).resolves.toEqual({ ok: true, value: DETAIL });
    expect(request().url).toBe('https://api.example/v1/staff/intakes/JE-7K3QX');
    const odd = setup(json(404, {}));
    await odd.api.getIntake('a/b?c');
    expect(odd.request().url).toBe('https://api.example/v1/staff/intakes/a%2Fb%3Fc');
  });

  it('posts a status change as JSON', async () => {
    const changed = { ...DETAIL, status: 'quoted', quoteSatang: 15_900_000 };
    const { api, request } = setup(json(200, changed));
    const change = { status: 'quoted', quoteSatang: 15_900_000, note: null } as const;
    await expect(api.changeStatus('JE-7K3QX', change)).resolves.toEqual({
      ok: true,
      value: changed,
    });
    const { url, init, headers } = request();
    expect(url).toBe('https://api.example/v1/staff/intakes/JE-7K3QX/status');
    expect(init?.method).toBe('POST');
    expect(init?.body).toBe(JSON.stringify(change));
    expect(headers.get('Content-Type')).toBe('application/json');
  });

  it('refuses a detail with a location off the globe', async () => {
    const { api } = setup(json(200, { ...DETAIL, location: { lat: 200, lng: 0 } }));
    await expect(api.getIntake('JE-7K3QX')).resolves.toMatchObject({ ok: false });
  });
});

describe('staff members', () => {
  it('lists, adds and updates', async () => {
    const list = setup(json(200, { members: MEMBERS }));
    await expect(list.api.listMembers()).resolves.toEqual({ ok: true, value: MEMBERS });
    expect(list.request().url).toBe('https://api.example/v1/staff/members');

    const add = setup(json(201, { members: MEMBERS }));
    const member = { code: ENROLMENT_CODE, label: 'ช่างบี', role: 'viewer' } as const;
    await expect(add.api.addMember(member)).resolves.toEqual({ ok: true, value: MEMBERS });
    expect(add.request().init?.body).toBe(JSON.stringify(member));

    const [first] = MEMBERS;
    const update = setup(json(200, { ...first, active: false }));
    await expect(update.api.updateMember(MANAGER.id, { active: false })).resolves.toEqual({
      ok: true,
      value: { ...first, active: false },
    });
    expect(update.request().url).toBe(`https://api.example/v1/staff/members/${MANAGER.id}`);
  });

  it('passes a failure through from list and add', async () => {
    const list = setup(problem(403, { reason: 'needs_manager' }));
    await expect(list.api.listMembers()).resolves.toEqual({
      ok: false,
      error: { kind: 'forbidden', reason: 'needs_manager' },
    });
    const add = setup(problem(409, { reason: 'already_staff' }));
    await expect(
      add.api.addMember({ code: ENROLMENT_CODE, label: 'x', role: 'viewer' }),
    ).resolves.toEqual({ ok: false, error: { kind: 'conflict', reason: 'already_staff' } });
  });
});

describe('settings', () => {
  const VIEW = {
    current: {
      version: 3,
      savedAt: '2026-12-09T07:05:00.000Z',
      savedBy: 'คุณเอ',
      estimator: ESTIMATOR,
    },
    history: [
      { version: 3, savedAt: '2026-12-09T07:05:00.000Z', savedBy: 'คุณเอ' },
      { version: 2, savedAt: '2026-12-08T07:05:00.000Z', savedBy: 'คุณเอ' },
    ],
  };

  it('reads the figures in use and the recent versions', async () => {
    const { api, request } = setup(json(200, VIEW));
    await expect(api.getSettings()).resolves.toEqual({ ok: true, value: VIEW });
    expect(request().url).toBe('https://api.example/v1/staff/settings');
    expect(request().init?.method).toBe('GET');
  });

  it('reads no settings yet, and stored figures that no longer pass', async () => {
    const empty = setup(json(200, { current: null, history: [] }));
    await expect(empty.api.getSettings()).resolves.toEqual({
      ok: true,
      value: { current: null, history: [] },
    });
    const broken = { ...VIEW, current: { ...VIEW.current, estimator: null } };
    await expect(setup(json(200, broken)).api.getSettings()).resolves.toEqual({
      ok: true,
      value: broken,
    });
  });

  it('refuses figures that are not whole numbers or an unknown system type', async () => {
    const fractional = {
      ...VIEW,
      current: { ...VIEW.current, estimator: { ...ESTIMATOR, panelWatt: 580.5 } },
    };
    await expect(setup(json(200, fractional)).api.getSettings()).resolves.toEqual({
      ok: false,
      error: { kind: 'unexpected', status: 200 },
    });
    const offers = [{ ...ESTIMATOR.offers[0], systemType: 'off_grid' }];
    const unknown = { ...VIEW, current: { ...VIEW.current, estimator: { ...ESTIMATOR, offers } } };
    await expect(setup(json(200, unknown)).api.getSettings()).resolves.toEqual({
      ok: false,
      error: { kind: 'unexpected', status: 200 },
    });
  });

  it('saves a new version on top of the one it loaded', async () => {
    const { api, request } = setup(json(201, { version: 4 }));
    await expect(api.saveSettings(3, ESTIMATOR)).resolves.toEqual({
      ok: true,
      value: { version: 4 },
    });
    const { url, init, headers } = request();
    expect(url).toBe('https://api.example/v1/staff/settings');
    expect(init?.method).toBe('POST');
    expect(headers.get('Content-Type')).toBe('application/json');
    expect(init?.body).toBe(JSON.stringify({ basedOnVersion: 3, estimator: ESTIMATOR }));
  });

  it('sends null as the base of the first save', async () => {
    const { api, request } = setup(json(201, { version: 1 }));
    await api.saveSettings(null, ESTIMATOR);
    expect(request().init?.body).toBe(
      JSON.stringify({ basedOnVersion: null, estimator: ESTIMATOR }),
    );
  });

  it('passes on a save that someone else beat, or a refused field', async () => {
    const stale = setup(problem(409, { reason: 'settings_changed' }));
    await expect(stale.api.saveSettings(3, ESTIMATOR)).resolves.toEqual({
      ok: false,
      error: { kind: 'conflict', reason: 'settings_changed' },
    });
    const refused = setup(problem(400, { field: 'offers.2.priceMaxSatang', reason: 'x' }));
    await expect(refused.api.saveSettings(3, ESTIMATOR)).resolves.toEqual({
      ok: false,
      error: { kind: 'validation', field: 'offers.2.priceMaxSatang' },
    });
    const demoted = setup(problem(403, { reason: 'not_manager' }));
    await expect(demoted.api.saveSettings(3, ESTIMATOR)).resolves.toEqual({
      ok: false,
      error: { kind: 'forbidden', reason: 'not_manager' },
    });
  });
});

describe('failures', () => {
  it.each([
    [
      problem(400, { field: 'quoteSatang', reason: 'x' }),
      { kind: 'validation', field: 'quoteSatang' },
    ],
    [problem(400), { kind: 'validation', field: null }],
    [new Response('bad', { status: 400 }), { kind: 'validation', field: null }],
    [problem(401), { kind: 'unauthenticated' }],
    [problem(403, { reason: 'not_staff' }), { kind: 'forbidden', reason: 'not_staff' }],
    [
      problem(403, { reason: 'cannot_change_own_access' }),
      { kind: 'forbidden', reason: 'cannot_change_own_access' },
    ],
    [problem(403), { kind: 'forbidden', reason: null }],
    [problem(404), { kind: 'not_found' }],
    [problem(409, { reason: 'last_manager' }), { kind: 'conflict', reason: 'last_manager' }],
    [new Response('', { status: 409 }), { kind: 'conflict', reason: null }],
    [json(429, {}, { 'Retry-After': '120' }), { kind: 'rate_limited', retryAfterSeconds: 120 }],
    [json(429, {}), { kind: 'rate_limited', retryAfterSeconds: null }],
    [json(502, {}), { kind: 'unavailable' }],
    [json(503, {}), { kind: 'unavailable' }],
    [json(504, {}), { kind: 'unavailable' }],
    [json(500, {}), { kind: 'unexpected', status: 500 }],
  ])('maps an error response to a failure (%#)', async (response, error) => {
    const { api } = setup(response);
    await expect(api.updateMember(MANAGER.id, { label: 'x' })).resolves.toEqual({
      ok: false,
      error,
    });
  });

  it('treats a non-JSON body (a proxy page) as unexpected', async () => {
    const { api } = setup(new Response('<html>', { status: 200 }));
    await expect(api.me()).resolves.toEqual({
      ok: false,
      error: { kind: 'unexpected', status: 200 },
    });
  });

  it('maps a network error to unavailable', async () => {
    const { api } = setup(new TypeError('Failed to fetch'));
    await expect(api.me()).resolves.toEqual({ ok: false, error: { kind: 'unavailable' } });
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
    const api = createStaffApi({
      baseUrl: 'https://api.example',
      fetch,
      idToken: () => 't',
      timeoutMs: 10,
    });
    await expect(api.me()).resolves.toEqual({ ok: false, error: { kind: 'unavailable' } });
  });
});

describe('parseRetryAfter', () => {
  it('reads seconds and ignores anything else', () => {
    expect(parseRetryAfter('30')).toBe(30);
    expect(parseRetryAfter(' 5 ')).toBe(5);
    expect(parseRetryAfter(null)).toBeNull();
    expect(parseRetryAfter('Wed, 21 Oct 2026 07:28:00 GMT')).toBeNull();
  });
});
