import liff from '@line/liff/core';
import GetIDToken from '@line/liff/get-id-token';
import IsInClient from '@line/liff/is-in-client';
import IsLoggedIn from '@line/liff/is-logged-in';
import Login from '@line/liff/login';
import Logout from '@line/liff/logout';
import type { LiffPort } from './liff-port.ts';

/**
 * The real LIFF SDK, pluggable build: only the modules the page calls are bundled (no analytics,
 * profile, messaging or share picker), which also keeps what the page loads from LINE small enough
 * for a strict CSP.
 */
export function createLineLiff(liffId: string): LiffPort {
  liff.use(new IsInClient());
  liff.use(new IsLoggedIn());
  liff.use(new Login());
  liff.use(new Logout());
  liff.use(new GetIDToken());
  return {
    init: () => liff.init({ liffId }),
    isLoggedIn: () => liff.isLoggedIn(),
    isInClient: () => liff.isInClient(),
    login: (redirectUri) => {
      liff.login(redirectUri === undefined ? undefined : { redirectUri });
    },
    logout: () => {
      liff.logout();
    },
    getIDToken: () => liff.getIDToken(),
  };
}
