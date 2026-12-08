import react from '@vitejs/plugin-react';
import { defaultClientConditions } from 'vite';
import { defineConfig } from 'vitest/config';

const CONDITIONS = ['@je-solar/source', ...defaultClientConditions];

export default defineConfig({
  plugins: [react()],
  resolve: { conditions: CONDITIONS },
  ssr: { resolve: { conditions: ['@je-solar/source', 'node'] } },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}', 'build/**/*.test.ts'],
    setupFiles: ['./src/test/setup.ts'],
    testTimeout: 10_000,
    restoreMocks: true,
    unstubEnvs: true,
    unstubGlobals: true,
    sequence: { shuffle: true },
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}', 'build/**/*.ts'],
      exclude: [
        'src/**/*.test.{ts,tsx}',
        'src/test/**',
        // Bootstrap: wires the real SDK and DOM together; covered by the browser preview.
        'src/main.tsx',
        // Thin wrapper over the LIFF SDK's own calls; nothing of ours to branch on.
        'src/infrastructure/line-liff.ts',
        'src/**/*.d.ts',
      ],
      reporter: ['text', 'text-summary', 'lcov'],
      thresholds: { lines: 90, branches: 90, functions: 90, statements: 90 },
    },
  },
});
