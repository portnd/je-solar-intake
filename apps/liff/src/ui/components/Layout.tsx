import { useEffect, useRef, type ReactNode } from 'react';

/** The sun mark and wordmark; drawn inline so the header needs no image request. */
export function BrandMark({ name }: { readonly name: string }): ReactNode {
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
      <span className="brand__name">{name}</span>
    </div>
  );
}

export interface ProgressProps {
  /** 1-based position among the counted steps. */
  readonly current: number;
  readonly total: number;
  readonly label: string;
}

export function Progress({ current, total, label }: ProgressProps): ReactNode {
  return (
    <div className="progress">
      <div className="progress__text">
        <span>
          ขั้นตอน {current} จาก {total}
        </span>
        <span className="progress__label">{label}</span>
      </div>
      <div
        className="progress__track"
        role="progressbar"
        aria-label="ความคืบหน้า"
        aria-valuemin={1}
        aria-valuemax={total}
        aria-valuenow={current}
        aria-valuetext={`ขั้นตอน ${String(current)} จาก ${String(total)}: ${label}`}
      >
        {Array.from({ length: total }, (_, index) => (
          <span
            key={index}
            className={index < current ? 'progress__seg progress__seg--done' : 'progress__seg'}
          />
        ))}
      </div>
    </div>
  );
}

export interface ScreenProps {
  readonly brandName: string;
  readonly progress?: ProgressProps | undefined;
  readonly title: string;
  readonly lead?: ReactNode;
  readonly children?: ReactNode;
  readonly footer?: ReactNode;
}

/**
 * One step: header, title, content and a bottom action bar that stays above the phone's home
 * indicator. Focus moves to the title on each new screen so screen readers announce it.
 */
export function Screen({
  brandName,
  progress,
  title,
  lead,
  children,
  footer,
}: ScreenProps): ReactNode {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
    window.scrollTo({ top: 0 });
  }, [title]);
  return (
    <div className="screen">
      <header className="topbar">
        <BrandMark name={brandName} />
      </header>
      {progress === undefined ? null : <Progress {...progress} />}
      <main className="content">
        <h1 className="title" ref={heading} tabIndex={-1}>
          {title}
        </h1>
        {lead === undefined ? null : <p className="lead">{lead}</p>}
        {children}
      </main>
      {footer === undefined ? null : <footer className="actions">{footer}</footer>}
    </div>
  );
}
