/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_LIFF_ID?: string;
  readonly VITE_API_BASE_URL?: string;
  /** "1" only for local previews; vite.config.ts refuses it next to a real API URL. */
  readonly VITE_LIFF_MOCK?: string;
  readonly VITE_IMAGERY_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
