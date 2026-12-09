import '@fontsource/ibm-plex-sans-thai/400.css';
import '@fontsource/ibm-plex-sans-thai/500.css';
import '@fontsource/ibm-plex-sans-thai/600.css';
import './ui/styles.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { readAppConfig } from './config.ts';
import { createStaffApi } from './infrastructure/api-client.ts';
import { createLineLiff } from './infrastructure/line-liff.ts';
import type { LiffPort } from './infrastructure/liff-port.ts';
import { createReloginGuard } from './infrastructure/relogin-guard.ts';
import { App } from './ui/App.tsx';

/** Session storage, if the browser allows it (it may throw in private modes). */
function sessionStore(): Storage | undefined {
  try {
    return window.sessionStorage;
  } catch {
    return undefined;
  }
}

/** Composition root: reads the build config, picks the LIFF adapter and renders the app. */
async function start(rootElement: HTMLElement): Promise<void> {
  const config = readAppConfig(
    {
      VITE_LIFF_ID: import.meta.env.VITE_LIFF_ID,
      VITE_API_BASE_URL: import.meta.env.VITE_API_BASE_URL,
      VITE_LIFF_MOCK: import.meta.env.VITE_LIFF_MOCK,
    },
    window.location,
  );
  const reload = (): void => {
    window.location.reload();
  };

  let liff: LiffPort;
  let fetchImpl: typeof fetch = window.fetch.bind(window);
  // The literal comparison is replaced at build time, so a production bundle has no mock code.
  if (import.meta.env.VITE_LIFF_MOCK === '1' && config.mode === 'mock') {
    const [{ createMockLiff }, { createMockFetch, createMockState }] = await Promise.all([
      import('./infrastructure/mock-liff.ts'),
      import('./infrastructure/mock-api.ts'),
    ]);
    // Preview switches: ?mock_role=manager|viewer|none (default manager), ?mock_fail=list.
    const params = new URLSearchParams(window.location.search);
    const roleParam = params.get('mock_role');
    const role = roleParam === 'viewer' || roleParam === 'none' ? roleParam : 'manager';
    liff = createMockLiff({ afterLogin: reload });
    fetchImpl = createMockFetch({
      state: createMockState({
        role,
        now: () => new Date(),
        newId: () => crypto.randomUUID(),
      }),
      delayMs: 350,
      failList: params.get('mock_fail') === 'list',
    });
  } else if (config.mode === 'line') {
    liff = createLineLiff(config.liffId);
  } else {
    throw new Error('The LIFF mock is not available in this build');
  }

  const api = createStaffApi({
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
        reloginGuard={createReloginGuard({ storage: sessionStore(), now: () => Date.now() })}
        currentUrl={() => window.location.href}
        reload={reload}
        copy={clipboard === undefined ? undefined : (text) => clipboard.writeText(text)}
      />
    </StrictMode>,
  );
}

const rootElement = document.getElementById('root');
if (rootElement !== null) {
  start(rootElement).catch((error: unknown) => {
    rootElement.textContent = 'เปิดหน้านี้ไม่สำเร็จ ลองโหลดใหม่อีกครั้ง';
    rootElement.className = 'fatal';
    throw error;
  });
}
