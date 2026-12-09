import { describe, expect, it } from 'vitest';
import {
  RELOGIN_KEY,
  RELOGIN_WINDOW_MS,
  createReloginGuard,
  type GuardStorage,
} from './relogin-guard.ts';

function memoryStorage(initial: Record<string, string> = {}): GuardStorage & {
  readonly items: Record<string, string>;
} {
  const items = { ...initial };
  return {
    items,
    getItem: (key) => items[key] ?? null,
    setItem: (key, value) => {
      items[key] = value;
    },
  };
}

describe('createReloginGuard', () => {
  it('allows one attempt per page load and remembers when', () => {
    const storage = memoryStorage();
    const guard = createReloginGuard({ storage, now: () => 1_000_000 });
    expect(guard.claim()).toBe(true);
    expect(guard.claim()).toBe(false);
    expect(storage.items[RELOGIN_KEY]).toBe('1000000');
  });

  it('refuses a second attempt right after the redirect, and allows one later', () => {
    const storage = memoryStorage({ [RELOGIN_KEY]: '1000000' });
    expect(createReloginGuard({ storage, now: () => 1_030_000 }).claim()).toBe(false);
    expect(createReloginGuard({ storage, now: () => 1_000_000 + RELOGIN_WINDOW_MS }).claim()).toBe(
      true,
    );
  });

  it('ignores a value it cannot read, or one from the future', () => {
    expect(
      createReloginGuard({
        storage: memoryStorage({ [RELOGIN_KEY]: 'junk' }),
        now: () => 5,
      }).claim(),
    ).toBe(true);
    expect(
      createReloginGuard({
        storage: memoryStorage({ [RELOGIN_KEY]: '9000000' }),
        now: () => 1_000_000,
      }).claim(),
    ).toBe(true);
  });

  it('still allows one attempt without storage, or when storage throws', () => {
    const none = createReloginGuard({ storage: undefined, now: () => 1 });
    expect(none.claim()).toBe(true);
    expect(none.claim()).toBe(false);
    const broken = createReloginGuard({
      storage: {
        getItem: () => {
          throw new Error('denied');
        },
        setItem: () => undefined,
      },
      now: () => 1,
    });
    expect(broken.claim()).toBe(true);
  });
});
