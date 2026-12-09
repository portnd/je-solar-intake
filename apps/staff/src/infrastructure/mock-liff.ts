import type { LiffPort } from './liff-port.ts';

/**
 * An in-memory stand-in for the LIFF SDK, for previewing the staff page in a desktop browser. Only
 * `main.tsx` loads it, behind a build-time `import.meta.env.VITE_LIFF_MOCK` check that the
 * production build never satisfies (vite.config.ts refuses it), so it is not in the image.
 */
export interface MockLiff extends LiffPort {
  /** Calls to `login` and `logout` so far, for inspecting the preview. */
  readonly calls: readonly string[];
}

export const MOCK_ID_TOKEN = 'mock-id-token';

export function createMockLiff(
  options: {
    readonly loggedIn?: boolean;
    /** Stands in for LINE Login's redirect back to the page. */
    readonly afterLogin?: () => void;
  } = {},
): MockLiff {
  const calls: string[] = [];
  let ready = false;
  let loggedIn = options.loggedIn ?? true;
  const assertReady = (): void => {
    if (!ready) throw new Error('liff.init() must be called first');
  };
  return {
    get calls() {
      return calls;
    },
    init: () => {
      ready = true;
      return Promise.resolve();
    },
    isLoggedIn: () => ready && loggedIn,
    isInClient: () => false,
    login: () => {
      assertReady();
      calls.push('login');
      loggedIn = true;
      options.afterLogin?.();
    },
    logout: () => {
      assertReady();
      calls.push('logout');
      loggedIn = false;
    },
    getIDToken: () => (ready && loggedIn ? MOCK_ID_TOKEN : null),
  };
}
