import '@fontsource/ibm-plex-sans-thai/400.css';
import '@fontsource/ibm-plex-sans-thai/500.css';
import '@fontsource/ibm-plex-sans-thai/600.css';
import '@fontsource/ibm-plex-sans-thai/700.css';
import './ui/styles.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { readAppConfig } from './config.ts';
import { sourceFromSearch } from './domain/source.ts';
import { createSurveyApi } from './infrastructure/api-client.ts';
import { createLocator } from './infrastructure/geolocation.ts';
import { createLineLiff } from './infrastructure/line-liff.ts';
import type { LiffPort } from './infrastructure/liff-port.ts';
import { App } from './ui/App.tsx';
import { basemapsFor } from './ui/map/basemaps.ts';

/** Composition root: reads the build config, picks the LIFF adapter and renders the app. */
async function start(rootElement: HTMLElement): Promise<void> {
  const config = readAppConfig(
    {
      VITE_LIFF_ID: import.meta.env.VITE_LIFF_ID,
      VITE_API_BASE_URL: import.meta.env.VITE_API_BASE_URL,
      VITE_LIFF_MOCK: import.meta.env.VITE_LIFF_MOCK,
      VITE_IMAGERY_KEY: import.meta.env.VITE_IMAGERY_KEY,
    },
    window.location,
  );
  const basemaps = basemapsFor(config.imageryKey);
  // Read before liff.init(), which may rewrite the address from `liff.state`.
  const initialSource = sourceFromSearch(window.location.search);

  let liff: LiffPort;
  let fetchImpl: typeof fetch = window.fetch.bind(window);
  // The literal comparison is replaced at build time, so a production bundle has no mock code.
  if (import.meta.env.VITE_LIFF_MOCK === '1' && config.mode === 'mock') {
    const [{ createMockLiff }, { createMockFetch }] = await Promise.all([
      import('./infrastructure/mock-liff.ts'),
      import('./infrastructure/mock-api.ts'),
    ]);
    // Preview switches: ?mock_client=0 (outside LINE), ?mock_estimator=off,
    // ?mock_fail=config,estimate,submit,send (503s and a failed sendMessages).
    const params = new URLSearchParams(window.location.search);
    const fail = new Set((params.get('mock_fail') ?? '').split(','));
    liff = createMockLiff({
      inClient: params.get('mock_client') !== '0',
      failSend: fail.has('send'),
    });
    fetchImpl = createMockFetch({
      estimatorAvailable: params.get('mock_estimator') !== 'off',
      fail: new Set((['config', 'estimate', 'submit'] as const).filter((route) => fail.has(route))),
      now: () => new Date(),
      delayMs: 450,
    });
  } else if (config.mode === 'line') {
    liff = createLineLiff(config.liffId);
  } else {
    throw new Error('The LIFF mock is not available in this build');
  }

  const api = createSurveyApi({
    baseUrl: config.apiBaseUrl,
    fetch: fetchImpl,
    idToken: () => liff.getIDToken(),
  });
  const clipboard = navigator.clipboard as Clipboard | undefined;

  createRoot(rootElement).render(
    <StrictMode>
      <App
        liff={liff}
        api={api}
        locate={createLocator('geolocation' in navigator ? navigator.geolocation : undefined)}
        basemaps={basemaps}
        source={() => initialSource ?? sourceFromSearch(window.location.search)}
        currentUrl={() => window.location.href}
        reload={() => {
          window.location.reload();
        }}
        copy={clipboard === undefined ? undefined : (text) => clipboard.writeText(text)}
      />
    </StrictMode>,
  );
}

const rootElement = document.getElementById('root');
if (rootElement !== null) {
  start(rootElement).catch((error: unknown) => {
    rootElement.textContent = 'เปิดหน้านี้ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง หรือโทร 093-598-2979';
    rootElement.className = 'fatal';
    throw error;
  });
}
