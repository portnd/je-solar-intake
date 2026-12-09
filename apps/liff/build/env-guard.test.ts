// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { checkBuildEnv } from './env-guard.ts';

/** Built at run time and low-entropy, so secret scanners do not mistake it for a real key. */
const FAKE_IMAGERY_KEY = `fake-imagery-${'x'.repeat(24)}`;

const ENV = { VITE_LIFF_ID: '1234567890-AbCdEfGh', VITE_API_BASE_URL: 'https://api.example' };

describe('checkBuildEnv', () => {
  it('accepts a production build', () => {
    expect(() => {
      checkBuildEnv(ENV);
    }).not.toThrow();
  });

  it('refuses the mock next to any API URL', () => {
    expect(() => {
      checkBuildEnv({ ...ENV, VITE_LIFF_MOCK: '1' });
    }).toThrow(/Refusing to build/u);
  });

  it('accepts the satellite flag and refuses other values', () => {
    expect(() => {
      checkBuildEnv({ ...ENV, VITE_SATELLITE: '1' });
    }).not.toThrow();
    expect(() => {
      checkBuildEnv({ ...ENV, VITE_SATELLITE: 'true' });
    }).toThrow(/VITE_SATELLITE/u);
  });

  it('refuses an imagery key under a VITE_ name, which could reach the page', () => {
    expect(() => {
      checkBuildEnv({ ...ENV, VITE_IMAGERY_KEY: FAKE_IMAGERY_KEY });
    }).toThrow(/must not reach the page/u);
    expect(() => {
      checkBuildEnv({ VITE_LIFF_MOCK: '1', VITE_IMAGERY_KEY: FAKE_IMAGERY_KEY });
    }).toThrow(/must not reach the page/u);
  });

  it('allows a mock build without an API URL (local CSP preview)', () => {
    expect(() => {
      checkBuildEnv({ VITE_LIFF_MOCK: '1' });
    }).not.toThrow();
  });

  it('refuses unknown mock values, a bad LIFF id and a non-origin API URL', () => {
    expect(() => {
      checkBuildEnv({ VITE_LIFF_MOCK: 'true' });
    }).toThrow(/VITE_LIFF_MOCK/u);
    expect(() => {
      checkBuildEnv({ ...ENV, VITE_LIFF_ID: '' });
    }).toThrow(/VITE_LIFF_ID/u);
    expect(() => {
      checkBuildEnv({ ...ENV, VITE_API_BASE_URL: 'https://api.example/v1' });
    }).toThrow(/VITE_API_BASE_URL/u);
    expect(() => {
      checkBuildEnv({ VITE_LIFF_ID: ENV.VITE_LIFF_ID });
    }).toThrow(/VITE_API_BASE_URL/u);
  });
});
