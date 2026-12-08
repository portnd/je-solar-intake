import { useId, type ReactNode } from 'react';
import { textLength } from '../../domain/draft.ts';

export interface ButtonProps {
  readonly children: ReactNode;
  readonly onClick?: () => void;
  readonly variant?: 'primary' | 'secondary' | 'ghost';
  readonly disabled?: boolean;
  readonly busy?: boolean;
  readonly type?: 'button' | 'submit';
  readonly wide?: boolean;
}

export function Button({
  children,
  onClick,
  variant = 'primary',
  disabled = false,
  busy = false,
  type = 'button',
  wide = false,
}: ButtonProps): ReactNode {
  return (
    <button
      type={type}
      className={`btn btn--${variant}${wide ? ' btn--wide' : ''}`}
      onClick={onClick}
      disabled={disabled || busy}
      aria-busy={busy}
    >
      {busy ? <span className="spinner spinner--inline" aria-hidden="true" /> : null}
      {children}
    </button>
  );
}

/** Back on the left, the main action on the right, on every step. */
export function StepActions({
  onBack,
  onNext,
  nextLabel = 'ถัดไป',
  nextDisabled = false,
  busy = false,
}: {
  readonly onBack?: (() => void) | undefined;
  readonly onNext: () => void;
  readonly nextLabel?: string;
  readonly nextDisabled?: boolean;
  readonly busy?: boolean;
}): ReactNode {
  return (
    <div className="actions__row">
      {onBack === undefined ? null : (
        <Button variant="secondary" onClick={onBack} disabled={busy}>
          <span aria-hidden="true">‹</span> ย้อนกลับ
        </Button>
      )}
      <Button onClick={onNext} disabled={nextDisabled} busy={busy} wide>
        {nextLabel}
      </Button>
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

export interface Choice<T extends string> {
  readonly value: T;
  readonly label: string;
  readonly hint?: string;
  readonly icon?: ReactNode;
}

/** Radio buttons drawn as large cards: native inputs, so keyboard and screen readers just work. */
export function ChoiceGroup<T extends string>({
  legend,
  hint,
  name,
  choices,
  value,
  onChange,
  error,
  columns = 1,
}: {
  readonly legend: string;
  readonly hint?: string;
  readonly name: string;
  readonly choices: readonly Choice<T>[];
  readonly value: T | null;
  readonly onChange: (value: T) => void;
  readonly error?: string | undefined;
  readonly columns?: 1 | 2;
}): ReactNode {
  const id = useId();
  return (
    <fieldset
      className="group"
      aria-describedby={error === undefined ? undefined : `${id}-error`}
      aria-invalid={error !== undefined}
    >
      <legend className="group__legend">{legend}</legend>
      {hint === undefined ? null : <p className="group__hint">{hint}</p>}
      <div className={`choices choices--${String(columns)}`}>
        {choices.map((choice) => (
          <label key={choice.value} className="choice">
            <input
              type="radio"
              name={name}
              value={choice.value}
              checked={value === choice.value}
              onChange={() => {
                onChange(choice.value);
              }}
            />
            <span className="choice__body">
              {choice.icon === undefined ? null : (
                <span className="choice__icon" aria-hidden="true">
                  {choice.icon}
                </span>
              )}
              <span className="choice__text">
                <span className="choice__label">{choice.label}</span>
                {choice.hint === undefined ? null : (
                  <span className="choice__hint">{choice.hint}</span>
                )}
              </span>
              <span className="choice__mark" aria-hidden="true" />
            </span>
          </label>
        ))}
      </div>
      <FieldError id={`${id}-error`} message={error} />
    </fieldset>
  );
}

/** Checkboxes drawn as cards (multi-select). */
export function CheckGroup<T extends string>({
  legend,
  hint,
  choices,
  values,
  onChange,
}: {
  readonly legend: string;
  readonly hint?: string;
  readonly choices: readonly Choice<T>[];
  readonly values: readonly T[];
  readonly onChange: (values: T[]) => void;
}): ReactNode {
  return (
    <fieldset className="group">
      <legend className="group__legend">{legend}</legend>
      {hint === undefined ? null : <p className="group__hint">{hint}</p>}
      <div className="choices choices--1">
        {choices.map((choice) => {
          const checked = values.includes(choice.value);
          return (
            <label key={choice.value} className="choice choice--check">
              <input
                type="checkbox"
                value={choice.value}
                checked={checked}
                onChange={() => {
                  onChange(
                    checked
                      ? values.filter((value) => value !== choice.value)
                      : [...values, choice.value],
                  );
                }}
              />
              <span className="choice__body">
                {choice.icon === undefined ? null : (
                  <span className="choice__icon" aria-hidden="true">
                    {choice.icon}
                  </span>
                )}
                <span className="choice__text">
                  <span className="choice__label">{choice.label}</span>
                  {choice.hint === undefined ? null : (
                    <span className="choice__hint">{choice.hint}</span>
                  )}
                </span>
                <span className="choice__mark" aria-hidden="true" />
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

/** Optional free text with a live character count (code points, as the API counts). */
export function TextAreaField({
  label,
  value,
  onChange,
  max,
  placeholder,
  error,
  rows = 3,
}: {
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly max: number;
  readonly placeholder?: string;
  readonly error?: string | undefined;
  readonly rows?: number;
}): ReactNode {
  const id = useId();
  const length = textLength(value);
  const over = length > max;
  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {label} <span className="field__optional">(ไม่บังคับ)</span>
      </label>
      <textarea
        id={id}
        className="input input--area"
        rows={rows}
        value={value}
        placeholder={placeholder}
        aria-invalid={over || error !== undefined}
        aria-describedby={`${id}-count${error === undefined ? '' : ` ${id}-error`}`}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
      <p id={`${id}-count`} className={over ? 'field__count field__count--over' : 'field__count'}>
        {length}/{max}
      </p>
      <FieldError id={`${id}-error`} message={error} />
    </div>
  );
}

export function Spinner({ label }: { readonly label: string }): ReactNode {
  return (
    <div className="loading" role="status" aria-live="polite">
      <span className="spinner" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

/** A message panel for problems: what happened, what to do, and how to reach a person. */
export function Notice({
  tone,
  title,
  children,
}: {
  readonly tone: 'info' | 'warning' | 'error' | 'success';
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

/** `0935982979` as `093-598-2979` for reading; the link dials the digits. */
export function formatPhone(phone: string): string {
  const digits = phone.replace(/\D/gu, '');
  if (digits.length === 10) return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
  if (digits.length === 9) return `${digits.slice(0, 2)}-${digits.slice(2, 5)}-${digits.slice(5)}`;
  return phone;
}

export function PhoneLink({ phone }: { readonly phone: string }): ReactNode {
  const digits = phone.replace(/[^\d+]/gu, '');
  return (
    <a className="phone-link" href={`tel:${digits}`}>
      โทร {formatPhone(phone)}
    </a>
  );
}
