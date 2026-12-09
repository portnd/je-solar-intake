import type { IntakeStatus } from '@je-solar/domain/contract';
import type { ReactNode } from 'react';
import { STATUS_LABELS } from '../../domain/labels.ts';

export interface ButtonProps {
  readonly children: ReactNode;
  readonly onClick?: () => void;
  readonly variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  readonly disabled?: boolean;
  readonly busy?: boolean;
  readonly type?: 'button' | 'submit';
  readonly small?: boolean;
}

export function Button({
  children,
  onClick,
  variant = 'primary',
  disabled = false,
  busy = false,
  type = 'button',
  small = false,
}: ButtonProps): ReactNode {
  return (
    <button
      type={type}
      className={`btn btn--${variant}${small ? ' btn--small' : ''}`}
      onClick={onClick}
      disabled={disabled || busy}
      aria-busy={busy}
    >
      {busy ? <span className="spinner spinner--inline" aria-hidden="true" /> : null}
      {children}
    </button>
  );
}

export function Spinner({ label = 'กำลังโหลด…' }: { readonly label?: string }): ReactNode {
  return (
    <div className="loading" role="status" aria-live="polite">
      <span className="spinner" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

/** A message panel: what happened and, in `children`, what to do. */
export function Notice({
  tone,
  title,
  children,
}: {
  readonly tone: 'info' | 'error' | 'success';
  readonly title?: string;
  readonly children?: ReactNode;
}): ReactNode {
  return (
    <div className={`notice notice--${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
      {title === undefined ? null : <p className="notice__title">{title}</p>}
      {children}
    </div>
  );
}

export function FieldError({
  id,
  message,
}: {
  readonly id: string;
  readonly message?: string | undefined;
}): ReactNode {
  if (message === undefined) return null;
  return (
    <p className="field-error" id={id} role="alert">
      {message}
    </p>
  );
}

export function StatusBadge({ status }: { readonly status: IntakeStatus }): ReactNode {
  return <span className={`badge badge--${status}`}>{STATUS_LABELS[status]}</span>;
}
