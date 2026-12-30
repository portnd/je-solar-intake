import liff from '@line/liff/core';
import CloseWindow from '@line/liff/close-window';
import GetIDToken from '@line/liff/get-id-token';
import IsInClient from '@line/liff/is-in-client';
import IsLoggedIn from '@line/liff/is-logged-in';
import Login from '@line/liff/login';
import SendMessages from '@line/liff/send-messages';
import type { LiffPort } from './liff-port.ts';
import { photoCardMessage } from './photo-card-message.ts';

/**
 * The real LIFF SDK, pluggable build: only the modules the app calls are bundled (no analytics,
 * profile, share picker or sub-window), which also keeps what the page loads from LINE small
 * enough for a strict CSP.
 */
export function createLineLiff(liffId: string): LiffPort {
  liff.use(new IsInClient());
  liff.use(new IsLoggedIn());
  liff.use(new Login());
  liff.use(new GetIDToken());
  liff.use(new SendMessages());
  liff.use(new CloseWindow());
  return {
    init: () => liff.init({ liffId }),
    isLoggedIn: () => liff.isLoggedIn(),
    isInClient: () => liff.isInClient(),
    login: (redirectUri) => {
      liff.login(redirectUri === undefined ? undefined : { redirectUri });
    },
    getIDToken: () => liff.getIDToken(),
    sendText: async (text) => {
      await liff.sendMessages([{ type: 'text', text }]);
    },
    sendPhotoCard: async (card) => {
      await liff.sendMessages([photoCardMessage(card)]);
    },
    closeWindow: () => {
      liff.closeWindow();
    },
  };
}
