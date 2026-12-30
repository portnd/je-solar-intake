import type { PhotoCard } from '../domain/photo-card.ts';
import type { LiffPort } from './liff-port.ts';

/**
 * An in-memory stand-in for the LIFF SDK, for previewing the app in a desktop browser. Only
 * `main.tsx` loads it, behind a build-time `import.meta.env.VITE_LIFF_MOCK` check that the
 * production build never satisfies (vite.config.ts refuses it), so it is not in the image.
 */
export interface MockLiff extends LiffPort {
  /** Texts "sent" so far, for inspecting the preview. */
  readonly sent: readonly string[];
  readonly cards: readonly PhotoCard[];
  readonly closed: boolean;
}

export const MOCK_ID_TOKEN = 'mock-id-token';

export function createMockLiff(
  options: { readonly inClient?: boolean; readonly failSend?: boolean } = {},
): MockLiff {
  const sent: string[] = [];
  const cards: PhotoCard[] = [];
  let ready = false;
  let closed = false;
  const assertReady = (): void => {
    if (!ready) throw new Error('liff.init() must be called first');
  };
  return {
    get sent() {
      return sent;
    },
    get cards() {
      return cards;
    },
    get closed() {
      return closed;
    },
    init: () => {
      ready = true;
      return Promise.resolve();
    },
    isLoggedIn: () => ready,
    isInClient: () => options.inClient ?? true,
    login: () => {
      assertReady();
    },
    getIDToken: () => (ready ? MOCK_ID_TOKEN : null),
    sendText: (text) => {
      assertReady();
      if (options.failSend === true) return Promise.reject(new Error('mock sendMessages failure'));
      sent.push(text);
      // eslint-disable-next-line no-console -- preview mode only: shows what would reach the chat
      console.info('[mock LIFF] sendMessages:\n' + text);
      return Promise.resolve();
    },
    sendPhotoCard: (card) => {
      assertReady();
      if (options.failSend === true) return Promise.reject(new Error('mock sendMessages failure'));
      cards.push(card);
      // eslint-disable-next-line no-console -- preview mode only
      console.info('[mock LIFF] photo card:\n' + JSON.stringify(card, null, 2));
      return Promise.resolve();
    },
    closeWindow: () => {
      assertReady();
      closed = true;
      // eslint-disable-next-line no-console -- preview mode only
      console.info('[mock LIFF] closeWindow()');
    },
  };
}
