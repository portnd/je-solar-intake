import type { PhotoCard } from '../domain/photo-card.ts';

/**
 * What the app needs from LINE's LIFF SDK. The real adapter wraps `@line/liff`; the preview mode
 * (`VITE_LIFF_MOCK=1`, dev server only) swaps in an in-memory fake so the app runs in a desktop
 * browser.
 */
export interface LiffPort {
  /** Must resolve before any other call (LIFF requires `liff.init` first). */
  init(): Promise<void>;
  isLoggedIn(): boolean;
  /** True inside the LINE app; `sendMessages` and `closeWindow` only work there. */
  isInClient(): boolean;
  /** Redirects to LINE Login; the page reloads afterwards. */
  login(redirectUri?: string): void;
  getIDToken(): string | null;
  /** Sends one text message into the chat the LIFF app was opened from. */
  sendText(text: string): Promise<void>;
  /** Posts the card with the camera and album buttons into the same chat. */
  sendPhotoCard(card: PhotoCard): Promise<void>;
  closeWindow(): void;
}
