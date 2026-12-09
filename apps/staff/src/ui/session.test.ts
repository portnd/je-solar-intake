import { describe, expect, it, vi } from 'vitest';
import { ENROLMENT_CODE, ESTIMATOR, MANAGER } from '../test/fixtures.ts';
import { fail, fakeApi, ok } from '../test/fakes.ts';
import { withSignIn } from './session.ts';

describe('withSignIn', () => {
  it('passes every call through and reports the first 401 only', async () => {
    const onUnauthenticated = vi.fn<() => void>();
    const api = fakeApi();
    const session = withSignIn(api, onUnauthenticated);
    await session.me();
    await session.listIntakes({ status: 'new' });
    await session.getIntake('JE-7K3QX');
    await session.changeStatus('JE-7K3QX', { status: 'contacted' });
    await session.listMembers();
    await session.addMember({ code: ENROLMENT_CODE, label: 'x', role: 'viewer' });
    await session.updateMember(MANAGER.id, { label: 'y' });
    await session.getSettings();
    await session.saveSettings(2, ESTIMATOR);
    expect(api.getSettings).toHaveBeenCalledOnce();
    expect(api.saveSettings).toHaveBeenCalledWith(2, ESTIMATOR);
    expect(api.listIntakes).toHaveBeenCalledWith({ status: 'new' });
    expect(api.changeStatus).toHaveBeenCalledWith('JE-7K3QX', { status: 'contacted' });
    expect(api.updateMember).toHaveBeenCalledWith(MANAGER.id, { label: 'y' });
    expect(onUnauthenticated).not.toHaveBeenCalled();

    api.getIntake.mockImplementation(() => fail({ kind: 'not_found' }));
    await session.getIntake('JE-7K3QX');
    expect(onUnauthenticated).not.toHaveBeenCalled();

    api.me.mockImplementation(() => fail({ kind: 'unauthenticated' }));
    await expect(session.me()).resolves.toEqual({ ok: false, error: { kind: 'unauthenticated' } });
    expect(onUnauthenticated).toHaveBeenCalledOnce();
    // Later 401s (other calls that were already in flight) do not sign in a second time.
    await session.me();
    expect(onUnauthenticated).toHaveBeenCalledOnce();
    api.me.mockImplementation(() => ok(MANAGER));
  });
});
