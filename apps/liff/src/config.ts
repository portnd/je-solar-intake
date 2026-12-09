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
  /** ArcGIS Location Platform key for satellite tiles; null shows only the street map. */
  readonly imageryKey: string | null;
};

export interface AppEnv {
  readonly VITE_LIFF_ID?: string | undefined;
  readonly VITE_API_BASE_URL?: string | undefined;
  readonly VITE_LIFF_MOCK?: string | undefined;
  readonly VITE_IMAGERY_KEY?: string | undefined;
}

/** LIFF ids look like `1656032314-Xgrw5Pmk`: the channel id, a dash and eight characters. */
export const LIFF_ID = /^\d{10}-[A-Za-z0-9]{8}$/u;

/** ArcGIS API keys are long URL-safe tokens (`AAPT…`); anything else is a mistake. */
export const IMAGERY_KEY = /^[A-Za-z0-9._-]{20,1000}$/u;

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

/** The optional imagery key: unset or empty means none; a malformed value is an error. */
export function imageryKeyFrom(env: AppEnv): string | null {
  const key = env.VITE_IMAGERY_KEY ?? '';
  if (key === '') return null;
  if (!IMAGERY_KEY.test(key)) throw new ConfigError('VITE_IMAGERY_KEY is malformed');
  return key;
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
    return { mode: 'mock', apiBaseUrl: page.origin, imageryKey: imageryKeyFrom(env) };
  }
  const liffId = env.VITE_LIFF_ID ?? '';
  if (!LIFF_ID.test(liffId)) throw new ConfigError('VITE_LIFF_ID is missing or malformed');
  const apiBaseUrl = env.VITE_API_BASE_URL ?? '';
  if (!isApiOrigin(apiBaseUrl)) {
    throw new ConfigError('VITE_API_BASE_URL must be an https origin');
  }
  return { mode: 'line', liffId, apiBaseUrl, imageryKey: imageryKeyFrom(env) };
}
