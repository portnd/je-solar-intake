import { CONSENT_VERSION } from '@je-solar/domain';
import { uuidV7Generator } from '@je-solar/kernel';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PostgresStaffDirectory } from '../src/infrastructure/postgres-staff-store.js';
import { PostgresSettingsReader } from '../src/infrastructure/postgres-survey-store.js';
import { runAddStaff } from '../src/cli/add-staff.js';
import {
  SETTINGS,
  bearer,
  isolatedDatabase,
  lineUserId,
  silentLogger,
  testApi,
  withAdmin,
  type IsolatedDatabase,
  type TestApi,
} from './support.js';

const STAFF_ORIGIN = 'https://staff.survey.je.co.th';

const ESTIMATE_ANSWERS = {
  usage: { kind: 'bill_amount', amountSatang: 300_000 },
  daytimeUse: 'some',
  plannedLoads: [],
  batteryInterest: 'unsure',
};

const intake = (note: string | null) => ({
  consentVersion: CONSENT_VERSION,
  location: { lat: 18.3381884, lng: 99.5429381 },
  addressNote: 'บ้านหลังที่ 2',
  roofType: 'metal_sheet',
  daytimeUse: 'some',
  plannedLoads: [],
  batteryInterest: 'unsure',
  phase: 'single',
  usage: { kind: 'bill_amount', amountSatang: 250_000 },
  surveySlots: [],
  note,
  source: 'richmenu',
});

// One walkthrough in story order (enrol, read, change, hand over, last manager), so the run order is
// fixed here although the suite shuffles elsewhere; it has a database of its own.
describe('staff API (ADR 0003)', { shuffle: false }, () => {
  let iso: IsolatedDatabase;
  let api: TestApi;
  const owner = lineUserId();
  const helper = lineUserId();
  const stranger = lineUserId();
  const references: string[] = [];

  const call = async (
    method: 'GET' | 'POST',
    url: string,
    user: string | null,
    payload?: unknown,
  ): Promise<{ status: number; body: Record<string, unknown> }> => {
    const response = await api.app.inject({
      method,
      url,
      headers: {
        origin: STAFF_ORIGIN,
        ...(user !== null && { authorization: bearer(user) }),
        ...(payload !== undefined && { 'content-type': 'application/json' }),
      },
      ...(payload !== undefined && { payload: JSON.stringify(payload) }),
    });
    return { status: response.statusCode, body: response.json() };
  };

  const enrolmentCode = async (user: string): Promise<string> => {
    const me = await call('GET', '/v1/staff/me', user);
    expect(me.body['kind']).toBe('not_staff');
    return String(me.body['enrolmentCode']);
  };

  beforeAll(async () => {
    iso = await isolatedDatabase('staff');
    // The real reader, so a saved version prices the next estimate (no stub in between).
    api = await testApi({
      db: iso.db,
      settings: new PostgresSettingsReader(iso.db, silentLogger()),
    });
    for (const note of ['โทรก่อนเข้า', null, 'บ่ายสะดวก']) {
      const customer = lineUserId();
      const response = await api.app.inject({
        method: 'POST',
        url: '/v1/survey/intakes',
        headers: { authorization: bearer(customer), 'content-type': 'application/json' },
        payload: JSON.stringify(intake(note)),
      });
      if (response.statusCode !== 201) throw new Error(`fixture survey: ${response.body}`);
      references.push(response.json<{ referenceCode: string }>().referenceCode);
    }
    const print: string[] = [];
    const code = await runAddStaff(
      api.staff,
      ['--code', await enrolmentCode(owner), '--label', 'เจ้าของ'],
      (line) => print.push(line),
    );
    if (code !== 0 || print[0] !== 'Added เจ้าของ as manager. Staff now: 1.') {
      throw new Error(`first manager not added: ${print.join(' ')}`);
    }
  });

  afterAll(async () => {
    await api.close();
    await iso.drop();
  });

  it('asks for a token and keeps strangers out, but tells them their enrolment code', async () => {
    expect((await call('GET', '/v1/staff/me', null)).status).toBe(401);
    expect((await call('GET', '/v1/staff/intakes', null)).status).toBe(401);
    const code = await enrolmentCode(stranger);
    expect(code).toMatch(/^[A-Za-z0-9_-]{43}$/u);
    expect(code).not.toContain(stranger);
    const list = await call('GET', '/v1/staff/intakes', stranger);
    expect(list.status).toBe(403);
    expect(list.body['details']).toEqual({ reason: 'not_staff' });
  });

  it('signs the first manager in, added from the command line and audited as the system', async () => {
    const me = await call('GET', '/v1/staff/me', owner);
    expect(me.body).toMatchObject({ kind: 'staff', label: 'เจ้าของ', role: 'manager' });
    const again = await runAddStaff(
      api.staff,
      ['--code', await enrolmentCode(stranger), '--label', 'x', '--role', 'boss'],
      () => undefined,
    );
    expect(again).toBe(64);
    const rows = await withAdmin(iso.adminUrl, (client) =>
      client.query(
        "SELECT actor_kind, details FROM survey.audit_events WHERE action = 'staff.added'",
      ),
    );
    expect(rows.rows).toContainEqual({ actor_kind: 'system', details: { role: 'manager' } });
  });

  it('lists surveys newest first without location, notes or identifiers', async () => {
    const list = await call('GET', '/v1/staff/intakes', owner);
    expect(list.status).toBe(200);
    const items = list.body['items'] as Record<string, unknown>[];
    expect(items.map((item) => item['referenceCode'])).toEqual([...references].reverse());
    expect(list.body['nextCursor']).toBeNull();
    for (const item of items) {
      expect(Object.keys(item).sort()).toEqual(
        [
          'billAmountSatang',
          'createdAt',
          'estimate',
          'quoteSatang',
          'referenceCode',
          'roofType',
          'source',
          'status',
          'usageKind',
        ].sort(),
      );
    }
    expect(items[0]).toMatchObject({
      status: 'new',
      billAmountSatang: 250_000,
      source: 'richmenu',
    });
  });

  it('filters by status and refuses unknown statuses and cursors', async () => {
    const fresh = await call('GET', '/v1/staff/intakes?status=new', owner);
    expect((fresh.body['items'] as unknown[]).length).toBeGreaterThan(0);
    expect((await call('GET', '/v1/staff/intakes?status=open', owner)).status).toBe(400);
    expect((await call('GET', '/v1/staff/intakes?before=nope', owner)).status).toBe(400);
    const none = await call(
      'GET',
      `/v1/staff/intakes?before=${'0'.repeat(8)}-0000-7000-8000-${'0'.repeat(12)}`,
      owner,
    );
    expect(none.body).toEqual({ items: [], nextCursor: null });
  });

  it('opens a survey with every answer and audits the read', async () => {
    const reference = references[0] ?? '';
    const opened = await call('GET', `/v1/staff/intakes/${reference.toLowerCase()}`, owner);
    expect(opened.status).toBe(200);
    expect(opened.body).toMatchObject({
      referenceCode: reference,
      location: { lat: 18.338188, lng: 99.542938 },
      addressNote: 'บ้านหลังที่ 2',
      customerNote: 'โทรก่อนเข้า',
      staffNote: null,
      statusChangedBy: null,
      history: [{ action: 'intake.submitted', by: null, from: null, to: null }],
    });
    const audits = await withAdmin(iso.adminUrl, (client) =>
      client.query(
        `SELECT a.action FROM survey.audit_events a JOIN survey.intakes i ON i.id = a.subject_id
         WHERE i.reference_code = $1 AND a.action = 'intake.viewed'`,
        [reference],
      ),
    );
    expect(audits.rowCount).toBe(1);
    expect((await call('GET', '/v1/staff/intakes/JE-00000', owner)).status).toBe(404);
    expect((await call('GET', '/v1/staff/intakes/not-a-code', owner)).status).toBe(404);
  });

  it('moves a survey through its lifecycle, keeping the quote when won', async () => {
    const reference = references[1] ?? '';
    const url = `/v1/staff/intakes/${reference}/status`;
    const contacted = await call('POST', url, owner, { status: 'contacted', note: ' นัดคุยพรุ่งนี้ ' });
    expect(contacted.status).toBe(200);
    expect(contacted.body).toMatchObject({
      status: 'contacted',
      staffNote: 'นัดคุยพรุ่งนี้',
      statusChangedBy: 'เจ้าของ',
    });

    const skip = await call('POST', url, owner, { status: 'won' });
    expect(skip.status).toBe(400);
    expect((await call('POST', url, owner, { status: 'teleported' })).status).toBe(400);

    await call('POST', url, owner, { status: 'survey_scheduled' });
    await call('POST', url, owner, { status: 'surveyed' });
    expect((await call('POST', url, owner, { status: 'quoted' })).status).toBe(400);
    const quoted = await call('POST', url, owner, { status: 'quoted', quoteSatang: 15_900_000 });
    expect(quoted.body).toMatchObject({ status: 'quoted', quoteSatang: 15_900_000 });
    // No note given: the note stays as it was.
    expect(quoted.body['staffNote']).toBe('นัดคุยพรุ่งนี้');

    const won = await call('POST', url, owner, { status: 'won', note: null });
    expect(won.body).toMatchObject({ status: 'won', quoteSatang: 15_900_000, staffNote: null });
    const history = won.body['history'] as {
      action: string;
      from: string | null;
      to: string | null;
    }[];
    expect(history.map((entry) => entry.to)).toEqual([
      null,
      'contacted',
      'survey_scheduled',
      'surveyed',
      'quoted',
      'won',
    ]);
    expect((await call('POST', url, owner, { status: 'lost' })).status).toBe(400);
    expect(
      (await call('POST', '/v1/staff/intakes/JE-00000/status', owner, { status: 'lost' })).status,
    ).toBe(404);
  });

  it('lets a manager add a viewer who can read but not change anything', async () => {
    const added = await call('POST', '/v1/staff/members', owner, {
      code: await enrolmentCode(helper),
      label: ' ช่างเอ ',
      role: 'viewer',
    });
    expect(added.status).toBe(201);
    expect(added.body['members']).toEqual(
      expect.arrayContaining([expect.objectContaining({ label: 'ช่างเอ', role: 'viewer' })]),
    );
    const duplicate = await call('POST', '/v1/staff/members', owner, {
      code: await enrolmentCode(stranger),
      label: 'คนแปลก',
      role: 'viewer',
    });
    expect(duplicate.status).toBe(201);
    const badCode = await call('POST', '/v1/staff/members', owner, {
      code: 'not-a-code',
      label: 'x',
      role: 'viewer',
    });
    expect(badCode.status).toBe(400);
    expect(badCode.body['details']).toMatchObject({ field: 'code' });

    expect((await call('GET', '/v1/staff/intakes', helper)).status).toBe(200);
    expect((await call('GET', `/v1/staff/intakes/${references[2] ?? ''}`, helper)).status).toBe(
      200,
    );
    const change = await call('POST', `/v1/staff/intakes/${references[2] ?? ''}/status`, helper, {
      status: 'contacted',
    });
    expect(change.status).toBe(403);
    expect(change.body['details']).toEqual({ reason: 'needs_manager' });
    expect((await call('GET', '/v1/staff/members', helper)).status).toBe(403);
  });

  it('refuses a second enrolment of the same person', async () => {
    const members = (await call('GET', '/v1/staff/members', owner)).body['members'] as {
      label: string;
    }[];
    expect(members.map((m) => m.label)).toContain('คนแปลก');
    const strangerMe = await call('GET', '/v1/staff/me', stranger);
    expect(strangerMe.body['kind']).toBe('staff');
    // The same person's code can no longer be fetched, so re-use the stored HMAC's code.
    const rows = await withAdmin(iso.adminUrl, (client) =>
      client.query<{ hmac: Buffer }>(
        "SELECT line_user_hmac AS hmac FROM survey.staff WHERE label = 'คนแปลก'",
      ),
    );
    const code = (rows.rows[0]?.hmac ?? Buffer.alloc(0)).toString('base64url');
    const dup = await call('POST', '/v1/staff/members', owner, {
      code,
      label: 'ซ้ำ',
      role: 'viewer',
    });
    expect(dup.status).toBe(409);
    expect(dup.body['details']).toEqual({ reason: 'already_staff' });
  });

  it('lets a manager set the estimator figures, versioned and audited, used at once', async () => {
    const empty = await call('GET', '/v1/staff/settings', owner);
    expect(empty.body).toEqual({ current: null, history: [] });
    expect((await call('GET', '/v1/staff/settings', helper)).status).toBe(403);
    expect(
      (
        await call('POST', '/v1/staff/settings', helper, {
          basedOnVersion: null,
          estimator: SETTINGS,
        })
      ).status,
    ).toBe(403);

    const before = await api.app.inject({
      method: 'POST',
      url: '/v1/survey/estimate',
      headers: { authorization: bearer(stranger), 'content-type': 'application/json' },
      payload: JSON.stringify(ESTIMATE_ANSWERS),
    });
    expect(before.json<{ estimate: { kind: string } }>().estimate.kind).toBe('unavailable');

    const bad = await call('POST', '/v1/staff/settings', owner, {
      basedOnVersion: null,
      estimator: { ...SETTINGS, daytimeShareBp: { most: 3_000, some: 5_000, little: 7_000 } },
    });
    expect(bad.status).toBe(400);
    expect(bad.body['details']).toMatchObject({ field: 'daytimeShareBp' });
    const extra = await call('POST', '/v1/staff/settings', owner, {
      basedOnVersion: null,
      estimator: { ...SETTINGS, secret: 1 },
    });
    expect(extra.status).toBe(400);

    const first = await call('POST', '/v1/staff/settings', owner, {
      basedOnVersion: null,
      estimator: SETTINGS,
    });
    expect(first).toEqual({ status: 201, body: { version: 1 } });
    const stale = await call('POST', '/v1/staff/settings', owner, {
      basedOnVersion: null,
      estimator: SETTINGS,
    });
    expect(stale.status).toBe(409);
    expect(stale.body['details']).toEqual({ reason: 'settings_changed' });
    const second = await call('POST', '/v1/staff/settings', owner, {
      basedOnVersion: 1,
      estimator: { ...SETTINGS, panelWatt: 580 },
    });
    expect(second.body).toEqual({ version: 2 });

    const now = await call('GET', '/v1/staff/settings', owner);
    expect(now.body).toMatchObject({
      current: { version: 2, savedBy: 'เจ้าของ', estimator: { ...SETTINGS, panelWatt: 580 } },
      history: [
        { version: 2, savedBy: 'เจ้าของ' },
        { version: 1, savedBy: 'เจ้าของ' },
      ],
    });

    const after = await api.app.inject({
      method: 'POST',
      url: '/v1/survey/estimate',
      headers: { authorization: bearer(stranger), 'content-type': 'application/json' },
      payload: JSON.stringify(ESTIMATE_ANSWERS),
    });
    expect(after.json<{ estimate: { kind: string } }>().estimate.kind).toBe('estimate');

    const audits = await withAdmin(iso.adminUrl, (client) =>
      client.query<{ details: unknown }>(
        "SELECT details FROM survey.audit_events WHERE action = 'settings.saved' ORDER BY occurred_at",
      ),
    );
    expect(audits.rows.map((row) => row.details)).toEqual([{ version: 1 }, { version: 2 }]);
  });

  it('shows stored figures the domain no longer accepts as none, never as figures', async () => {
    await withAdmin(iso.adminUrl, async (client) => {
      const row = await client.query<{ id: string }>(
        "SELECT id FROM survey.staff WHERE label = 'เจ้าของ'",
      );
      await client.query(
        `INSERT INTO survey.settings (id, version, estimator, pea_lookup_enabled, created_by)
         VALUES ($1, 3, $2, false, $3)`,
        [
          uuidV7Generator.next<'SettingsId'>(),
          JSON.stringify({ panelWatt: 'big' }),
          row.rows[0]?.id,
        ],
      );
    });
    const shown = await call('GET', '/v1/staff/settings', owner);
    expect(shown.body['current']).toMatchObject({ version: 3, estimator: null });
    const fixed = await call('POST', '/v1/staff/settings', owner, {
      basedOnVersion: 3,
      estimator: SETTINGS,
    });
    expect(fixed.body).toEqual({ version: 4 });
  });

  it('changes members but never the acting manager’s own access', async () => {
    const members = (await call('GET', '/v1/staff/members', owner)).body['members'] as {
      id: string;
      label: string;
    }[];
    const me = members.find((m) => m.label === 'เจ้าของ');
    const helperRow = members.find((m) => m.label === 'ช่างเอ');
    if (me === undefined || helperRow === undefined) throw new Error('members missing');

    const own = await call('POST', `/v1/staff/members/${me.id}`, owner, { role: 'viewer' });
    expect(own.status).toBe(403);
    expect(own.body['details']).toEqual({ reason: 'cannot_change_own_access' });
    expect(
      (await call('POST', `/v1/staff/members/${me.id}`, owner, { label: 'คุณเจ้าของ' })).status,
    ).toBe(200);
    expect((await call('POST', `/v1/staff/members/${helperRow.id}`, owner, {})).status).toBe(400);
    expect(
      (
        await call('POST', `/v1/staff/members/${uuidV7Generator.next<'StaffId'>()}`, owner, {
          active: false,
        })
      ).status,
    ).toBe(404);
    expect((await call('POST', '/v1/staff/members/nope', owner, { active: false })).status).toBe(
      404,
    );

    const promoted = await call('POST', `/v1/staff/members/${helperRow.id}`, owner, {
      role: 'manager',
    });
    expect(promoted.body).toMatchObject({ role: 'manager', active: true });
    const removed = await call('POST', `/v1/staff/members/${me.id}`, helper, { active: false });
    expect(removed.body).toMatchObject({ active: false });
    expect((await call('GET', '/v1/staff/me', owner)).body['kind']).toBe('not_staff');
  });

  it('never leaves the staff without an active manager, even when two managers race', async () => {
    const directory = new PostgresStaffDirectory(iso.db, uuidV7Generator);
    const members = await directory.list();
    const managers = members.filter((m) => m.active && m.role === 'manager');
    expect(managers.map((m) => m.label)).toEqual(['ช่างเอ']);
    const last = managers[0];
    if (last === undefined) throw new Error('no manager');
    const now = new Date('2026-12-09T04:00:00Z');
    expect(await directory.update(last.id, { active: false }, last, now)).toEqual({
      kind: 'last_manager',
    });
    const former = members.find((m) => !m.active);
    if (former === undefined) throw new Error('no former manager');
    expect(await directory.update(last.id, { label: 'x' }, former, now)).toEqual({
      kind: 'actor_not_manager',
    });
  });

  it('lets the staff origin call the API from a browser', async () => {
    const preflight = await api.app.inject({
      method: 'OPTIONS',
      url: '/v1/staff/intakes',
      headers: {
        origin: STAFF_ORIGIN,
        'access-control-request-method': 'POST',
        'access-control-request-headers': 'authorization,content-type',
      },
    });
    expect(preflight.statusCode).toBe(204);
    expect(preflight.headers['access-control-allow-origin']).toBe(STAFF_ORIGIN);
  });
});
