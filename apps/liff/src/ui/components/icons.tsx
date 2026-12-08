import type { ReactNode } from 'react';

/** Line icons drawn inline (no icon font or image request); they inherit the text colour. */

function Icon({ children }: { readonly children: ReactNode }): ReactNode {
  return (
    <svg
      className="icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

export const RoofTileIcon = (): ReactNode => (
  <Icon>
    <path d="M2 12 12 4l10 8" />
    <path d="M5 10v9h14v-9" />
    <path d="M7 12.5h10M7 15.5h10" />
  </Icon>
);

export const RoofMetalIcon = (): ReactNode => (
  <Icon>
    <path d="M2 12 12 4l10 8" />
    <path d="M5 10v9h14v-9" />
    <path d="M9 7.5v4M12 5.5v6M15 7.5v4" />
  </Icon>
);

export const RoofFlatIcon = (): ReactNode => (
  <Icon>
    <path d="M3 8h18" />
    <path d="M4 8v11h16V8" />
    <path d="M9 19v-5h6v5" />
  </Icon>
);

export const QuestionIcon = (): ReactNode => (
  <Icon>
    <circle cx="12" cy="12" r="9" />
    <path d="M9.6 9.3a2.5 2.5 0 0 1 4.8.9c0 1.6-2.4 2.1-2.4 3.6" />
    <path d="M12 17h.01" />
  </Icon>
);

export const BoltIcon = (): ReactNode => (
  <Icon>
    <path d="M13 2 4 14h7l-1 8 9-12h-7z" />
  </Icon>
);

export const CarIcon = (): ReactNode => (
  <Icon>
    <path d="M5 16V11l2-5h10l2 5v5" />
    <path d="M3 16h18v3H3z" />
    <path d="M7 19v1.5M17 19v1.5M5 11h14" />
  </Icon>
);

export const SnowIcon = (): ReactNode => (
  <Icon>
    <rect x="3" y="5" width="18" height="8" rx="2" />
    <path d="M6 10h12M8 16l-1 3M12 16v3M16 16l1 3" />
  </Icon>
);

export const BatteryIcon = (): ReactNode => (
  <Icon>
    <rect x="3" y="7" width="16" height="10" rx="2" />
    <path d="M22 11v2M11 9l-2 3h4l-2 3" />
  </Icon>
);

export const CrossIcon = (): ReactNode => (
  <Icon>
    <circle cx="12" cy="12" r="9" />
    <path d="m9 9 6 6M15 9l-6 6" />
  </Icon>
);

export const LocateIcon = (): ReactNode => (
  <Icon>
    <circle cx="12" cy="12" r="3" />
    <circle cx="12" cy="12" r="7.5" />
    <path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22" />
  </Icon>
);

export const SunIcon = (): ReactNode => (
  <Icon>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
  </Icon>
);

export const ChatIcon = (): ReactNode => (
  <Icon>
    <path d="M4 5h16v11H9l-5 4z" />
    <path d="M8 9.5h8M8 12.5h5" />
  </Icon>
);

export const ShieldIcon = (): ReactNode => (
  <Icon>
    <path d="M12 3 5 6v5c0 4.5 3 8.3 7 10 4-1.7 7-5.5 7-10V6z" />
    <path d="m9 12 2 2 4-4" />
  </Icon>
);

export const CalendarIcon = (): ReactNode => (
  <Icon>
    <rect x="3" y="5" width="18" height="16" rx="2" />
    <path d="M3 10h18M8 3v4M16 3v4" />
  </Icon>
);
