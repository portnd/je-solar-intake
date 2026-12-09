import { describe, expect, it, vi } from 'vitest';
import { MOCK_ID_TOKEN, createMockLiff } from './mock-liff.ts';

describe('createMockLiff', () => {
  it('behaves like a logged-in desktop browser once initialised', async () => {
    const liff = createMockLiff();
    expect(liff.getIDToken()).toBeNull();
    expect(liff.isLoggedIn()).toBe(false);
    await liff.init();
    expect(liff.isLoggedIn()).toBe(true);
    expect(liff.isInClient()).toBe(false);
    expect(liff.getIDToken()).toBe(MOCK_ID_TOKEN);
  });

  it('signs out and in again', async () => {
    const afterLogin = vi.fn<() => void>();
    const liff = createMockLiff({ loggedIn: false, afterLogin });
    await liff.init();
    expect(liff.getIDToken()).toBeNull();
    liff.login();
    expect(afterLogin).toHaveBeenCalledOnce();
    expect(liff.getIDToken()).toBe(MOCK_ID_TOKEN);
    liff.logout();
    expect(liff.isLoggedIn()).toBe(false);
    expect(liff.calls).toEqual(['login', 'logout']);
  });

  it('refuses calls before init, like the SDK', () => {
    const liff = createMockLiff();
    expect(() => {
      liff.login();
    }).toThrow(/init/u);
    expect(() => {
      liff.logout();
    }).toThrow(/init/u);
  });
});
