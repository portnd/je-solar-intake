import { AppError, err, uuidV7Generator } from '@je-solar/kernel';
import { describe, expect, it, vi } from 'vitest';
import { SETTINGS, fixedClock } from '../../test/support.js';
import type { CustomerSealer } from './ports.js';
import type { IntakeReview, SettingsStore, StaffActor, StaffDirectory } from './staff-ports.js';
import { MAX_STAFF_NOTE_CHARS, STAFF_PAGE_SIZE, StaffService } from './staff-service.js';

const sealer: CustomerSealer = {
  seal: () => ({ keyId: 'k', ciphertext: Buffer.alloc(29) }),
  open: () => err(new AppError('INTERNAL', 'unused')),
  hmac: (value) => Buffer.from(value.padEnd(32, '#').slice(0, 32)),
};

const MANAGER: StaffActor = {
  id: uuidV7Generator.next<'StaffId'>(),
  label: 'ผู้จัดการ',
  role: 'manager',
};
const VIEWER: StaffActor = { id: uuidV7Generator.next<'StaffId'>(), label: 'ช่าง', role: 'viewer' };

function service(
  overrides: {
    directory?: Partial<StaffDirectory>;
    review?: Partial<IntakeReview>;
    settings?: Partial<SettingsStore>;
  } = {},
) {
  const directory: StaffDirectory = {
    findActive: vi.fn(() => Promise.resolve(null)),
    list: vi.fn(() => Promise.resolve([])),
    add: vi.fn(() => Promise.resolve({ kind: 'added' as const })),
    update: vi.fn(() => Promise.resolve({ kind: 'not_found' as const })),
    ...overrides.directory,
  };
  const review: IntakeReview = {
    list: vi.fn(() => Promise.resolve([])),
    open: vi.fn(() => Promise.resolve(null)),
    changeStatus: vi.fn(() => Promise.resolve({ kind: 'not_found' as const })),
    ...overrides.review,
  };
  const settings: SettingsStore = {
    current: vi.fn(() => Promise.resolve(null)),
    history: vi.fn(() => Promise.resolve([])),
    save: vi.fn(() => Promise.resolve({ kind: 'saved' as const, version: 1 })),
    ...overrides.settings,
  };
  return {
    directory,
    review,
    staff: new StaffService({
      clock: fixedClock('2026-12-09T03:00:00Z'),
      ids: uuidV7Generator,
      sealer,
      directory,
      review,
      settings,
    }),
  };
}

const reason = (result: { ok: boolean; error?: AppError }) =>
  result.ok ? null : [result.error?.code, result.error?.details?.['reason']];

describe('StaffService', () => {
  it('re-checks roles even if a route forgot to', async () => {
    const { staff } = service();
    expect(
      reason(await staff.changeIntakeStatus(VIEWER, 'JE-ABCDE', { status: 'contacted' })),
    ).toEqual(['FORBIDDEN', 'needs_manager']);
    expect(reason(await staff.listStaff(VIEWER))).toEqual(['FORBIDDEN', 'needs_manager']);
    expect(reason(await staff.addStaff(VIEWER, { code: '', label: '', role: '' }))).toEqual([
      'FORBIDDEN',
      'needs_manager',
    ]);
    expect(reason(await staff.updateStaff(VIEWER, MANAGER.id, { label: 'x' }))).toEqual([
      'FORBIDDEN',
      'needs_manager',
    ]);
  });

  it('asks for one row more than a page to know whether there is a next one', async () => {
    const rows = Array.from({ length: STAFF_PAGE_SIZE + 1 }, (_, i) => ({ id: `id-${String(i)}` }));
    const list = vi.fn(() => Promise.resolve(rows as never));
    const { staff } = service({ review: { list } });
    const page = await staff.listIntakes(VIEWER, {});
    expect(list).toHaveBeenCalledWith({
      status: null,
      before: null,
      limit: STAFF_PAGE_SIZE + 1,
    });
    expect(page.ok && page.value.items.length).toBe(STAFF_PAGE_SIZE);
    expect(page.ok && page.value.nextCursor).toBe(`id-${String(STAFF_PAGE_SIZE - 1)}`);
  });

  it('checks a status change’s note and maps the store’s outcomes', async () => {
    const { staff } = service({
      review: {
        changeStatus: vi.fn(() =>
          Promise.resolve({
            kind: 'rejected' as const,
            error: new AppError('VALIDATION_FAILED', 'no', { details: { field: 'status' } }),
          }),
        ),
      },
    });
    const long = await staff.changeIntakeStatus(MANAGER, 'JE-ABCDE', {
      status: 'contacted',
      note: 'ก'.repeat(MAX_STAFF_NOTE_CHARS + 1),
    });
    expect(long.ok ? null : long.error.details).toMatchObject({ field: 'note' });
    const rejected = await staff.changeIntakeStatus(MANAGER, 'JE-ABCDE', {
      status: 'contacted',
      note: '  ',
    });
    expect(rejected.ok ? null : rejected.error.details).toEqual({ field: 'status' });
    expect(reason(await staff.changeIntakeStatus(MANAGER, 'bad', { status: 'contacted' }))).toEqual(
      ['NOT_FOUND', undefined],
    );
  });

  it('passes a blank note as "clear it" and a missing note as "leave it"', async () => {
    const changeStatus = vi.fn(() => Promise.resolve({ kind: 'not_found' as const }));
    const { staff } = service({ review: { changeStatus } });
    await staff.changeIntakeStatus(MANAGER, 'JE-ABCDE', { status: 'contacted', note: ' \r\n ' });
    await staff.changeIntakeStatus(MANAGER, 'JE-ABCDE', { status: 'contacted' });
    expect(changeStatus.mock.calls.map((call) => (call as unknown[])[2])).toEqual([
      { set: true, value: null },
      { set: false, value: null },
    ]);
  });

  it('validates staff changes before the store sees them', async () => {
    const update = vi
      .fn()
      .mockResolvedValueOnce({ kind: 'last_manager' })
      .mockResolvedValueOnce({ kind: 'actor_not_manager' });
    const { staff } = service({ directory: { update } });
    const other = uuidV7Generator.next<'StaffId'>();
    expect(reason(await staff.updateStaff(MANAGER, other, { label: '  ' }))).toEqual([
      'VALIDATION_FAILED',
      undefined,
    ]);
    expect(reason(await staff.updateStaff(MANAGER, other, { role: 'owner' }))).toEqual([
      'VALIDATION_FAILED',
      undefined,
    ]);
    expect(update).not.toHaveBeenCalled();
    expect(reason(await staff.updateStaff(MANAGER, other, { active: false }))).toEqual([
      'CONFLICT',
      'last_manager',
    ]);
    expect(reason(await staff.updateStaff(MANAGER, other, { role: 'viewer' }))).toEqual([
      'FORBIDDEN',
      'not_manager',
    ]);
  });

  it('validates an enrolment before adding it', async () => {
    const add = vi.fn(() => Promise.resolve({ kind: 'added' as const }));
    const { staff } = service({ directory: { add } });
    const code = Buffer.alloc(32, 7).toString('base64url');
    expect(reason(await staff.addStaff(MANAGER, { code, label: '', role: 'viewer' }))).toEqual([
      'VALIDATION_FAILED',
      undefined,
    ]);
    expect(reason(await staff.addStaff(MANAGER, { code, label: 'ช่าง', role: 'chief' }))).toEqual([
      'VALIDATION_FAILED',
      undefined,
    ]);
    expect(add).not.toHaveBeenCalled();
    expect((await staff.addStaff(null, { code, label: 'ช่าง', role: 'viewer' })).ok).toBe(true);
    expect(add).toHaveBeenCalledWith(expect.objectContaining({ addedBy: null, role: 'viewer' }));
  });

  it('maps a signed-in LINE user to the allowlist or to their enrolment code', async () => {
    const { staff } = service({
      directory: { findActive: vi.fn().mockResolvedValueOnce(MANAGER).mockResolvedValueOnce(null) },
    });
    expect(await staff.signIn({ lineUserId: `U${'a'.repeat(32)}` })).toEqual({
      kind: 'staff',
      actor: MANAGER,
    });
    const outsider = await staff.signIn({ lineUserId: `U${'b'.repeat(32)}` });
    expect(outsider).toEqual({
      kind: 'not_staff',
      enrolmentCode: Buffer.from(`U${'b'.repeat(31)}`).toString('base64url'),
    });
  });

  it('checks settings before the store sees them and maps the store’s refusals', async () => {
    const save = vi
      .fn()
      .mockResolvedValueOnce({ kind: 'actor_not_manager' })
      .mockResolvedValueOnce({ kind: 'stale', currentVersion: 4 });
    const { staff } = service({ settings: { save } });
    expect(reason(await staff.getSettings(VIEWER))).toEqual(['FORBIDDEN', 'needs_manager']);
    expect(
      reason(await staff.saveSettings(VIEWER, { basedOnVersion: null, estimator: SETTINGS })),
    ).toEqual(['FORBIDDEN', 'needs_manager']);
    const invalid = await staff.saveSettings(MANAGER, {
      basedOnVersion: null,
      estimator: { ...SETTINGS, offers: [] },
    });
    expect(invalid.ok ? null : invalid.error.details).toMatchObject({ field: 'offers' });
    expect(save).not.toHaveBeenCalled();
    expect(
      reason(await staff.saveSettings(MANAGER, { basedOnVersion: 3, estimator: SETTINGS })),
    ).toEqual(['FORBIDDEN', 'not_manager']);
    expect(
      reason(await staff.saveSettings(MANAGER, { basedOnVersion: 3, estimator: SETTINGS })),
    ).toEqual(['CONFLICT', 'settings_changed']);
    expect(save).toHaveBeenLastCalledWith(
      expect.objectContaining({ basedOnVersion: 3, actor: MANAGER, estimator: SETTINGS }),
    );
  });
});
