/**
 * What the staff page needs from LINE's LIFF SDK. The real adapter wraps `@line/liff`; the preview
 * mode (`VITE_LIFF_MOCK=1`, localhost only) swaps in an in-memory fake so the page runs in a
 * desktop browser without LINE.
 */
export interface LiffPort {
  /** Must resolve before any other call (LIFF requires `liff.init` first). */
  init(): Promise<void>;
  isLoggedIn(): boolean;
  /** True inside the LINE app, where LIFF signs in by itself and `login` is not available. */
  isInClient(): boolean;
  /** Redirects to LINE Login; the page reloads afterwards. */
  login(redirectUri?: string): void;
  /** Forgets the session in this browser, so the next `login` asks LINE for a fresh token. */
  logout(): void;
  /** The ID token, kept by the SDK in memory; `null` when signed out. */
  getIDToken(): string | null;
}
