/**
 * The app's build-time configuration (Vite `import.meta.env`), checked once at start. The same
 * rules run in vite.config.ts at build time (build/env-guard.ts), so a bad value fails the build
 * rather than the customer's screen; this check is the second line.
 */

export type AppConfig = (
  | { readonly mode: 'line'; readonly liffId: string; readonly apiBaseUrl: string }
  /** Preview with a fake LIFF and the dev server's mock API on the page's own origin. */
  | { readonly mode: 'mock'; readonly apiBaseUrl: string }
) & {
  /**
   * Whether the satellite map is offered. The tiles come from the page's own server, which holds
   * the ArcGIS key (ADR 0002 §2, amended 2026-12-09); the page never sees the key.
   */
  readonly satellite: boolean;
};

export interface AppEnv {
  readonly VITE_LIFF_ID?: string | undefined;
  readonly VITE_API_BASE_URL?: string | undefined;
  readonly VITE_LIFF_MOCK?: string | undefined;
  readonly VITE_SATELLITE?: string | undefined;
}

/** LIFF ids look like `1656032314-Xgrw5Pmk`: the channel id, a dash and eight characters. */
export const LIFF_ID = /^\d{10}-[A-Za-z0-9]{8}$/u;

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

export function isLoopbackHost(hostname: string): boolean {
  return LOOPBACK_HOSTS.has(hostname);
}

/**
 * An API origin: `https://host[:port]`, or plain http only on a loopback host (local testing of
 * the image). No path, query or trailing slash, so `${base}/v1/...` is always well formed.
 */
export function isApiOrigin(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.origin !== value) return false;
  return url.protocol === 'https:' || (url.protocol === 'http:' && isLoopbackHost(url.hostname));
}

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigError';
  }
}

/** `VITE_SATELLITE`: "1" offers the satellite map, unset or empty does not; anything else is an error. */
export function satelliteFrom(env: AppEnv): boolean {
  const value = env.VITE_SATELLITE ?? '';
  if (value === '') return false;
  if (value !== '1') throw new ConfigError('VITE_SATELLITE must be "1" or unset');
  return true;
}

/**
 * `pageOrigin` and `pageHost` are the page's own location: the mock mode refuses to run anywhere
 * but a loopback host, so it can never answer for a real customer even if mis-built.
 */
export function readAppConfig(
  env: AppEnv,
  page: { readonly origin: string; readonly hostname: string },
): AppConfig {
  const mock = env.VITE_LIFF_MOCK ?? '';
  if (mock !== '') {
    if (mock !== '1') throw new ConfigError('VITE_LIFF_MOCK must be "1" or unset');
    if (!isLoopbackHost(page.hostname)) {
      throw new ConfigError('The LIFF mock runs only on localhost');
    }
    return { mode: 'mock', apiBaseUrl: page.origin, satellite: satelliteFrom(env) };
  }
  const liffId = env.VITE_LIFF_ID ?? '';
  if (!LIFF_ID.test(liffId)) throw new ConfigError('VITE_LIFF_ID is missing or malformed');
  const apiBaseUrl = env.VITE_API_BASE_URL ?? '';
  if (!isApiOrigin(apiBaseUrl)) {
    throw new ConfigError('VITE_API_BASE_URL must be an https origin');
  }
  return { mode: 'line', liffId, apiBaseUrl, satellite: satelliteFrom(env) };
}
