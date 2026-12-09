/**
 * Stops a sign-in loop. An expired token (401) sends staff through LINE Login again, but if the
 * API keeps refusing the fresh token (a clock or audience mismatch, a wrong LIFF id) that would
 * redirect for ever. The guard allows one attempt per page load, and none within `windowMs` of the
 * last one, remembered in session storage across the login redirect. Only a timestamp is stored:
 * never the token.
 */
export interface ReloginGuard {
  /** True once: the caller may sign in again now. */
  readonly claim: () => boolean;
}

export const RELOGIN_KEY = 'je-staff:relogin-at';
export const RELOGIN_WINDOW_MS = 2 * 60_000;

/** The parts of `Storage` the guard uses; any of them may throw (private mode, quota). */
export type GuardStorage = Pick<Storage, 'getItem' | 'setItem'>;

export function createReloginGuard(deps: {
  readonly storage: GuardStorage | undefined;
  readonly now: () => number;
  readonly windowMs?: number;
}): ReloginGuard {
  const windowMs = deps.windowMs ?? RELOGIN_WINDOW_MS;
  let claimed = false;
  return {
    claim: () => {
      if (claimed) return false;
      claimed = true;
      const now = deps.now();
      try {
        const last = Number(deps.storage?.getItem(RELOGIN_KEY) ?? '');
        if (Number.isFinite(last) && last > 0 && now - last >= 0 && now - last < windowMs) {
          return false;
        }
        deps.storage?.setItem(RELOGIN_KEY, String(now));
      } catch {
        // No storage: the once-per-load rule still holds.
      }
      return true;
    },
  };
}
