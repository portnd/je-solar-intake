import { vi, type Mock } from 'vitest';
import type { ApiFailure, ApiResult, StaffApi } from '../infrastructure/api-client.ts';
import type { LiffPort } from '../infrastructure/liff-port.ts';
import { DETAIL, MANAGER, MANAGER_MEMBER, MEMBERS, SUMMARY } from './fixtures.ts';

/** Every method of a port as a typed mock. */
export type Fake<T> = {
  [K in keyof T]: T[K] extends (...args: infer A) => infer R ? Mock<(...args: A) => R> : never;
};

export const ok = <T>(value: T): Promise<ApiResult<T>> => Promise.resolve({ ok: true, value });
export const fail = <T>(error: ApiFailure): Promise<ApiResult<T>> =>
  Promise.resolve({ ok: false, error });

export function fakeApi(overrides: Partial<Fake<StaffApi>> = {}): Fake<StaffApi> {
  return {
    me: vi.fn<StaffApi['me']>(() => ok(MANAGER)),
    listIntakes: vi.fn<StaffApi['listIntakes']>(() => ok({ items: [SUMMARY], nextCursor: null })),
    getIntake: vi.fn<StaffApi['getIntake']>(() => ok(DETAIL)),
    changeStatus: vi.fn<StaffApi['changeStatus']>(() => ok(DETAIL)),
    listMembers: vi.fn<StaffApi['listMembers']>(() => ok(MEMBERS)),
    addMember: vi.fn<StaffApi['addMember']>(() => ok(MEMBERS)),
    updateMember: vi.fn<StaffApi['updateMember']>((id) =>
      ok(MEMBERS.find((m) => m.id === id) ?? MANAGER_MEMBER),
    ),
    getSettings: vi.fn<StaffApi['getSettings']>(() => ok({ current: null, history: [] })),
    saveSettings: vi.fn<StaffApi['saveSettings']>(() => ok({ version: 1 })),
    ...overrides,
  };
}

export function fakeLiff(overrides: Partial<Fake<LiffPort>> = {}): Fake<LiffPort> {
  return {
    init: vi.fn<LiffPort['init']>(() => Promise.resolve()),
    isLoggedIn: vi.fn<LiffPort['isLoggedIn']>(() => true),
    isInClient: vi.fn<LiffPort['isInClient']>(() => false),
    login: vi.fn<LiffPort['login']>(),
    logout: vi.fn<LiffPort['logout']>(),
    getIDToken: vi.fn<LiffPort['getIDToken']>(() => 'id-token'),
    ...overrides,
  };
}
