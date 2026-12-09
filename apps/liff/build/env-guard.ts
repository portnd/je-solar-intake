import { isApiOrigin, LIFF_ID, type AppEnv } from '../src/config.ts';

/**
 * Build-time check of the Vite env (vite.config.ts runs it for `vite build`). The LIFF mock can
 * only be built with no API URL at all, so a mock bundle can never talk to the production API;
 * the app also refuses the mock on any host but localhost (src/config.ts), and the Dockerfile
 * clears the variable and requires an https API.
 */
export function checkBuildEnv(env: AppEnv & { readonly VITE_IMAGERY_KEY?: string }): void {
  const mock = env.VITE_LIFF_MOCK ?? '';
  const apiBaseUrl = env.VITE_API_BASE_URL ?? '';
  // Anything named VITE_* can end up in the page. The imagery key belongs to nginx alone.
  if ((env.VITE_IMAGERY_KEY ?? '') !== '') {
    throw new Error(
      'VITE_IMAGERY_KEY is no longer used: the key must not reach the page. Pass IMAGERY_KEY ' +
        '(the image build arg, or the env for the Vite dev proxy) and VITE_SATELLITE=1.',
    );
  }
  const satellite = env.VITE_SATELLITE ?? '';
  if (satellite !== '' && satellite !== '1') {
    throw new Error('VITE_SATELLITE must be "1" or unset.');
  }
  if (mock !== '') {
    if (mock !== '1') throw new Error('VITE_LIFF_MOCK must be "1" or unset.');
    if (apiBaseUrl !== '') {
      throw new Error(
        'Refusing to build: VITE_LIFF_MOCK=1 cannot be combined with VITE_API_BASE_URL. ' +
          'The mock is for local previews only and uses the dev server mock API.',
      );
    }
    return;
  }
  if (!LIFF_ID.test(env.VITE_LIFF_ID ?? '')) {
    throw new Error('VITE_LIFF_ID is missing or malformed (expected e.g. 1234567890-AbCdEfGh).');
  }
  if (!isApiOrigin(apiBaseUrl)) {
    throw new Error(
      'VITE_API_BASE_URL must be an https origin such as https://api.example.com ' +
        '(no path or trailing slash; http only for localhost).',
    );
  }
}
