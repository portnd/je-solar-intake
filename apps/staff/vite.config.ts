import react from '@vitejs/plugin-react';
import { defaultClientConditions, defineConfig, loadEnv } from 'vite';
import { securityHeaders } from './build/csp.ts';
import { checkBuildEnv } from './build/env-guard.ts';

/** Workspace packages resolve to their TypeScript sources (see tsconfig.base.json). */
const SOURCE_CONDITION = '@je-solar/source';

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, import.meta.dirname, 'VITE_');
  if (command === 'build') checkBuildEnv(env);
  const apiOrigin = env['VITE_API_BASE_URL'] ?? '';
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
    // A port of its own, so the customer page (5173) and this one can run side by side.
    server: { port: 5174, strictPort: true },
    // `vite preview` sends the production headers, so CSP problems show before the image. A
    // mock build has no API URL: its fake API answers in the page, so 'self' is enough.
    preview: {
      port: 4174,
      strictPort: true,
      headers: securityHeaders(apiOrigin === '' ? null : apiOrigin),
    },
  };
});
