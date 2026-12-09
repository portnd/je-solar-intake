import { describe, expect, it } from 'vitest';
import { ESTIMATOR } from '../test/fixtures.ts';
import { createStaffApi } from './api-client.ts';
import {
  MOCK_ENROLMENT_CODE,
  createMockFetch,
  createMockState,
  handleMockRequest,
  type MockRole,
} from './mock-api.ts';
import { MOCK_ID_TOKEN } from './mock-liff.ts';

const NOW = new Date('2026-12-09T07:00:00.000Z');

function setup(role: MockRole = 'manager', token: string | null = MOCK_ID_TOKEN) {
  let next = 0;
  const state = createMockState({
    role,
    now: () => NOW,
    newId: () => `01936b2e-0000-7000-8000-${String(++next).padStart(12, '0')}`,
  });
  const api = createStaffApi({
    baseUrl: 'http://localhost:5174',
    fetch: createMockFetch({ state, delayMs: 0 }),
    idToken: () => token,
  });
  return { api, state };
}

/** The value of a result the test expects to succeed. */
function value<T>(result: { ok: true; value: T } | { ok: false }): T {
  if (!result.ok) throw new Error('expected success');
  return result.value;
}

describe('mock staff API', () => {
  it('signs in as the chosen role, or answers with an enrolment code', async () => {
    expect(value(await setup('manager').api.me())).toMatchObject({
      kind: 'staff',
      role: 'manager',
    });
    expect(value(await setup('viewer').api.me())).toMatchObject({ kind: 'staff', role: 'viewer' });
    expect(value(await setup('none').api.me())).toEqual({
      kind: 'not_staff',
      enrolmentCode: MOCK_ENROLMENT_CODE,
    });
    await expect(setup('none').api.listIntakes({})).resolves.toEqual({
      ok: false,
      error: { kind: 'forbidden', reason: 'not_staff' },
    });
  });

  it('refuses a request with no token', () => {
    const { state } = setup();
    expect(
      handleMockRequest(
        {
          method: 'GET',
          path: '/v1/staff/me',
          search: new URLSearchParams(),
          authorization: null,
          body: undefined,
        },
        state,
      ).status,
    ).toBe(401);
  });

  it('pages through the surveys newest first, with a status filter', async () => {
    const { api } = setup();
    const first = value(await api.listIntakes({}));
    expect(first.items).toHaveLength(4);
    expect(first.nextCursor).not.toBeNull();
    const second = value(await api.listIntakes({ before: first.nextCursor ?? '' }));
    expect(second.items).toHaveLength(2);
    expect(second.nextCursor).toBeNull();
    const all = [...first.items, ...second.items].map((s) => s.createdAt);
    expect(all).toEqual([...all].sort().reverse());
    const quoted = value(await api.listIntakes({ status: 'quoted' }));
    expect(quoted.items.map((s) => s.status)).toEqual(['quoted']);
  });

  it('opens a survey and refuses an unknown one', async () => {
    const { api } = setup('viewer');
    expect(value(await api.getIntake('JE-7K3QX')).customerNote).toBe('สะดวกช่วงเย็น');
    await expect(api.getIntake('JE-00000')).resolves.toEqual({
      ok: false,
      error: { kind: 'not_found' },
    });
  });

  it('moves a status along the lifecycle for managers only', async () => {
    const viewer = setup('viewer');
    await expect(viewer.api.changeStatus('JE-7K3QX', { status: 'contacted' })).resolves.toEqual({
      ok: false,
      error: { kind: 'forbidden', reason: 'needs_manager' },
    });
    const { api } = setup();
    const moved = value(
      await api.changeStatus('JE-7K3QX', { status: 'contacted', note: ' โทรแล้ว ' }),
    );
    expect(moved).toMatchObject({
      status: 'contacted',
      staffNote: 'โทรแล้ว',
      statusChangedBy: 'คุณเอ',
    });
    expect(moved.history.at(-1)).toMatchObject({ from: 'new', to: 'contacted' });
    await expect(api.changeStatus('JE-7K3QX', { status: 'won' })).resolves.toEqual({
      ok: false,
      error: { kind: 'validation', field: 'status' },
    });
    await expect(api.changeStatus('JE-00000', { status: 'won' })).resolves.toMatchObject({
      ok: false,
      error: { kind: 'not_found' },
    });
  });

  it('needs a quote to quote, keeps it when won, and clears a blank note', async () => {
    const { api } = setup();
    await expect(api.changeStatus('JE-8C1DF', { status: 'quoted' })).resolves.toEqual({
      ok: false,
      error: { kind: 'validation', field: 'quoteSatang' },
    });
    const won = value(await api.changeStatus('JE-8C1DF', { status: 'won', note: '  ' }));
    expect(won).toMatchObject({ status: 'won', quoteSatang: 15_900_000, staffNote: null });
    await expect(
      api.changeStatus('JE-4H8TR', { status: 'survey_scheduled', note: 'x'.repeat(2001) }),
    ).resolves.toEqual({ ok: false, error: { kind: 'validation', field: 'note' } });
  });

  it('adds staff once, and refuses bad codes and labels', async () => {
    const { api } = setup();
    const member = { code: MOCK_ENROLMENT_CODE, label: ' ช่างซี ', role: 'viewer' } as const;
    const added = value(await api.addMember(member));
    expect(added.at(-1)).toMatchObject({ label: 'ช่างซี', role: 'viewer', active: true });
    await expect(api.addMember(member)).resolves.toEqual({
      ok: false,
      error: { kind: 'conflict', reason: 'already_staff' },
    });
    await expect(api.addMember({ ...member, code: 'short' })).resolves.toEqual({
      ok: false,
      error: { kind: 'validation', field: 'code' },
    });
    await expect(api.addMember({ ...member, code: 'y'.repeat(43), label: ' ' })).resolves.toEqual({
      ok: false,
      error: { kind: 'validation', field: 'label' },
    });
  });

  it('updates staff, but not your own access', async () => {
    const { api, state } = setup();
    const [manager, viewer] = state.members;
    if (manager === undefined || viewer === undefined) throw new Error('seed');
    expect(value(await api.updateMember(viewer.id, { role: 'manager' })).role).toBe('manager');
    expect(value(await api.updateMember(viewer.id, { active: false })).active).toBe(false);
    expect(value(await api.updateMember(manager.id, { label: 'คุณเอ ใหม่' })).label).toBe('คุณเอ ใหม่');
    await expect(api.updateMember(manager.id, { active: false })).resolves.toEqual({
      ok: false,
      error: { kind: 'forbidden', reason: 'cannot_change_own_access' },
    });
    await expect(api.updateMember(viewer.id, { label: ' ' })).resolves.toEqual({
      ok: false,
      error: { kind: 'validation', field: 'label' },
    });
    await expect(
      api.updateMember('01936b2e-0000-7000-8000-00000000ffff', { active: false }),
    ).resolves.toEqual({ ok: false, error: { kind: 'not_found' } });
  });

  it('keeps staff management to managers', async () => {
    await expect(setup('viewer').api.listMembers()).resolves.toEqual({
      ok: false,
      error: { kind: 'forbidden', reason: 'needs_manager' },
    });
    expect(value(await setup().api.listMembers())).toHaveLength(2);
  });

  it('starts with no settings, then keeps each save as a new version', async () => {
    const { api } = setup();
    expect(value(await api.getSettings())).toEqual({ current: null, history: [] });
    expect(value(await api.saveSettings(null, ESTIMATOR))).toEqual({ version: 1 });
    const cheaper = { ...ESTIMATOR, exportCentisatangPerKwh: 10_000 };
    expect(value(await api.saveSettings(1, cheaper))).toEqual({ version: 2 });
    const saved = { savedAt: NOW.toISOString(), savedBy: 'คุณเอ' };
    expect(value(await api.getSettings())).toEqual({
      current: { version: 2, ...saved, estimator: cheaper },
      history: [
        { version: 2, ...saved },
        { version: 1, ...saved },
      ],
    });
  });

  it('refuses a save based on an old version, or figures the domain refuses', async () => {
    const { api, state } = setup();
    await api.saveSettings(null, ESTIMATOR);
    for (const basedOn of [null, 7]) {
      await expect(api.saveSettings(basedOn, ESTIMATOR)).resolves.toEqual({
        ok: false,
        error: { kind: 'conflict', reason: 'settings_changed' },
      });
    }
    const tiers = ESTIMATOR.tariff.tiers.map((tier, i) =>
      i === 1 ? { ...tier, uptoKwh: 100 } : tier,
    );
    await expect(
      api.saveSettings(1, { ...ESTIMATOR, tariff: { ...ESTIMATOR.tariff, tiers } }),
    ).resolves.toEqual({ ok: false, error: { kind: 'validation', field: 'tiers.1.uptoKwh' } });
    expect(
      handleMockRequest(
        {
          method: 'POST',
          path: '/v1/staff/settings',
          search: new URLSearchParams(),
          authorization: 'Bearer t',
          body: { basedOnVersion: 1 },
        },
        state,
      ),
    ).toMatchObject({ status: 400, body: { details: { field: 'body' } } });
    expect(state.settings).toHaveLength(1);
  });

  it('lists at most 20 versions', async () => {
    const { api } = setup();
    for (let version = 0; version < 22; version += 1) {
      await api.saveSettings(version === 0 ? null : version, ESTIMATOR);
    }
    const view = value(await api.getSettings());
    expect(view.current?.version).toBe(22);
    expect(view.history.map((entry) => entry.version)).toEqual(
      Array.from({ length: 20 }, (_, i) => 22 - i),
    );
  });

  it('keeps the settings to managers', async () => {
    const viewer = setup('viewer').api;
    for (const result of [await viewer.getSettings(), await viewer.saveSettings(null, ESTIMATOR)]) {
      expect(result).toEqual({ ok: false, error: { kind: 'forbidden', reason: 'needs_manager' } });
    }
  });

  it('answers unknown routes with 404 and can fail the list', async () => {
    const { state } = setup();
    for (const [method, path] of [
      ['GET', '/v1/nothing'],
      ['DELETE', '/v1/staff/intakes/JE-7K3QX'],
      ['GET', '/v1/staff/intakes/JE-7K3QX/status'],
      ['DELETE', '/v1/staff/settings'],
    ] as const) {
      expect(
        handleMockRequest(
          {
            method,
            path,
            search: new URLSearchParams(),
            authorization: 'Bearer t',
            body: undefined,
          },
          state,
        ).status,
      ).toBe(404);
    }
    expect(
      handleMockRequest(
        {
          method: 'GET',
          path: '/v1/staff/intakes',
          search: new URLSearchParams('status=bogus'),
          authorization: 'Bearer t',
          body: undefined,
        },
        state,
      ).status,
    ).toBe(400);
    const api = createStaffApi({
      baseUrl: 'http://localhost:5174',
      fetch: createMockFetch({ state, delayMs: 0, failList: true }),
      idToken: () => 't',
    });
    await expect(api.listIntakes({})).resolves.toEqual({
      ok: false,
      error: { kind: 'unavailable' },
    });
  });
});
