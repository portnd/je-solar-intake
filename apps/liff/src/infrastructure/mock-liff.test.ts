import { describe, expect, it, vi } from 'vitest';
import { buildPhotoCard } from '../domain/photo-card.ts';
import { MOCK_ID_TOKEN, createMockLiff } from './mock-liff.ts';

describe('createMockLiff', () => {
  it('behaves like a logged-in LIFF client once initialised', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    const liff = createMockLiff();
    expect(liff.getIDToken()).toBeNull();
    expect(liff.isLoggedIn()).toBe(false);
    await liff.init();
    expect(liff.isLoggedIn()).toBe(true);
    expect(liff.isInClient()).toBe(true);
    expect(liff.getIDToken()).toBe(MOCK_ID_TOKEN);
    await liff.sendText('hello');
    expect(liff.sent).toEqual(['hello']);
    await liff.sendPhotoCard(buildPhotoCard(false));
    expect(liff.cards).toHaveLength(1);
    liff.login();
    liff.closeWindow();
    expect(liff.closed).toBe(true);
    expect(info).toHaveBeenCalledTimes(3);
  });

  it('refuses calls before init, like the SDK', () => {
    const liff = createMockLiff();
    expect(() => {
      liff.closeWindow();
    }).toThrow(/init/u);
    expect(() => {
      liff.login();
    }).toThrow(/init/u);
  });

  it('can act as an external browser or a failing sendMessages', async () => {
    const liff = createMockLiff({ inClient: false, failSend: true });
    await liff.init();
    expect(liff.isInClient()).toBe(false);
    await expect(liff.sendText('x')).rejects.toThrow(/failure/u);
    await expect(liff.sendPhotoCard(buildPhotoCard(false))).rejects.toThrow(/failure/u);
  });
});
