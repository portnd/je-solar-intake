import { describe, expect, it } from 'vitest';
import { ConfigError, isApiOrigin, isLoopbackHost, readAppConfig } from './config.ts';

/** Built at run time and low-entropy, so secret scanners do not mistake it for a real key. */
const FAKE_IMAGERY_KEY = `fake-imagery-${'x'.repeat(24)}`;

const PAGE = { origin: 'https://liff.example', hostname: 'liff.example' };
const LOCAL = { origin: 'http://127.0.0.1:5173', hostname: '127.0.0.1' };
const ENV = { VITE_LIFF_ID: '1234567890-AbCdEfGh', VITE_API_BASE_URL: 'https://api.example' };

describe('readAppConfig', () => {
  it('reads the LINE mode', () => {
    expect(readAppConfig(ENV, PAGE)).toEqual({
      mode: 'line',
      liffId: '1234567890-AbCdEfGh',
      apiBaseUrl: 'https://api.example',
      imageryKey: null,
    });
  });

  it('reads an optional imagery key and refuses a malformed one', () => {
    expect(readAppConfig({ ...ENV, VITE_IMAGERY_KEY: FAKE_IMAGERY_KEY }, PAGE).imageryKey).toBe(
      FAKE_IMAGERY_KEY,
    );
    expect(readAppConfig({ ...ENV, VITE_IMAGERY_KEY: '' }, PAGE).imageryKey).toBeNull();
    for (const key of ['short', 'has spaces in it but is long enough', 'a'.repeat(1001)]) {
      expect(() => readAppConfig({ ...ENV, VITE_IMAGERY_KEY: key }, PAGE)).toThrow(
        /VITE_IMAGERY_KEY/u,
      );
    }
  });

  it('refuses a missing or malformed LIFF id', () => {
    expect(() => readAppConfig({ ...ENV, VITE_LIFF_ID: undefined }, PAGE)).toThrow(ConfigError);
    expect(() => readAppConfig({ ...ENV, VITE_LIFF_ID: 'abc' }, PAGE)).toThrow(/VITE_LIFF_ID/u);
  });

  it('refuses an API URL that is not an https origin', () => {
    for (const url of [
      undefined,
      '',
      'http://api.example',
      'https://api.example/',
      'https://api.example/v1',
      'ftp://x',
    ]) {
      expect(() => readAppConfig({ ...ENV, VITE_API_BASE_URL: url }, PAGE)).toThrow(
        /VITE_API_BASE_URL/u,
      );
    }
  });

  it('runs the mock only on a loopback host, against the page origin', () => {
    expect(readAppConfig({ VITE_LIFF_MOCK: '1' }, LOCAL)).toEqual({
      mode: 'mock',
      apiBaseUrl: LOCAL.origin,
      imageryKey: null,
    });
    expect(() => readAppConfig({ ...ENV, VITE_LIFF_MOCK: '1' }, PAGE)).toThrow(/localhost/u);
    expect(() => readAppConfig({ VITE_LIFF_MOCK: 'yes' }, LOCAL)).toThrow(/VITE_LIFF_MOCK/u);
  });
});

describe('isApiOrigin', () => {
  it('accepts https origins and plain http on loopback only', () => {
    expect(isApiOrigin('https://api.example')).toBe(true);
    expect(isApiOrigin('https://api.example:8443')).toBe(true);
    expect(isApiOrigin('http://localhost:8080')).toBe(true);
    expect(isApiOrigin('http://api.example')).toBe(false);
    expect(isApiOrigin('https://api.example/path')).toBe(false);
    expect(isApiOrigin('https://user@api.example')).toBe(false);
    expect(isApiOrigin('not a url')).toBe(false);
  });

  it('knows the loopback hosts', () => {
    expect(isLoopbackHost('localhost')).toBe(true);
    expect(isLoopbackHost('[::1]')).toBe(true);
    expect(isLoopbackHost('localhost.example')).toBe(false);
  });
});
