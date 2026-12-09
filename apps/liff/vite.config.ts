import react from '@vitejs/plugin-react';
import { defaultClientConditions, defineConfig, loadEnv } from 'vite';
import { securityHeaders } from './build/csp.ts';
import { checkBuildEnv } from './build/env-guard.ts';
import { imageryProxy } from './build/imagery-proxy.ts';

/** Workspace packages resolve to their TypeScript sources (see tsconfig.base.json). */
const SOURCE_CONDITION = '@je-solar/source';

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, import.meta.dirname, 'VITE_');
  if (command === 'build') checkBuildEnv(env);
  const apiOrigin = env['VITE_API_BASE_URL'] ?? '';
  // The satellite key is read from the plain env (no VITE_ prefix), so it stays in this process.
  const proxy = imageryProxy(loadEnv(mode, import.meta.dirname, 'IMAGERY_')['IMAGERY_KEY']);
  return {
    plugins: [react()],
    resolve: { conditions: [SOURCE_CONDITION, ...defaultClientConditions] },
    build: {
      target: 'es2022',
      sourcemap: false,
      // Assets as files, not data: URIs, so the CSP stays narrow and caching works per file.
      assetsInlineLimit: 0,
      reportCompressedSize: false,
    },
    server: { port: 5173, strictPort: true, proxy },
    // `vite preview` sends the production headers, so CSP problems show before the image. A
    // mock build has no API URL: its fake API answers in the page, so 'self' is enough.
    preview: {
      port: 4173,
      strictPort: true,
      proxy,
      headers: securityHeaders(apiOrigin === '' ? null : apiOrigin),
    },
  };
});
