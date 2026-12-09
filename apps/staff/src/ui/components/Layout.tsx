import { useEffect, useRef, type ReactNode } from 'react';

/** The sun mark and wordmark; drawn inline so the header needs no image request. */
export function BrandMark(): ReactNode {
  return (
    <div className="brand">
      <svg className="brand__logo" viewBox="0 0 40 40" aria-hidden="true" focusable="false">
        <rect width="40" height="40" rx="10" className="brand__tile" />
        <circle cx="20" cy="17" r="6" className="brand__sun" />
        <g className="brand__rays">
          <path d="M20 5.5v3M20 25.5v3M8.5 17h3M28.5 17h3M11.9 8.9l2.1 2.1M26 23l2.1 2.1M11.9 25.1L14 23M26 11l2.1-2.1" />
        </g>
        <path d="M9 31h22l-2.5 4.5h-17z" className="brand__panel" />
      </svg>
      <span className="brand__name">
        JE Solar <span className="brand__sub">ทีมงาน</span>
      </span>
    </div>
  );
}

export interface ScreenProps {
  readonly title: string;
  /** Header content beside the brand: navigation and who is signed in. */
  readonly nav?: ReactNode;
  readonly lead?: ReactNode;
  readonly children?: ReactNode;
}

/**
 * One page: header, title and content. Focus moves to the title on each new page so screen
 * readers announce it.
 */
export function Screen({ title, nav, lead, children }: ScreenProps): ReactNode {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
    window.scrollTo({ top: 0 });
  }, [title]);
  return (
    <div className="screen">
      <header className="topbar">
        <BrandMark />
        {nav}
      </header>
      <main className="content">
        <h1 className="title" ref={heading} tabIndex={-1}>
          {title}
        </h1>
        {lead === undefined ? null : <p className="lead">{lead}</p>}
        {children}
      </main>
    </div>
  );
}
