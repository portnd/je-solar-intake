import { nextStatuses, type IntakeStatus } from '@je-solar/domain/contract';
import { useId, useState, type ReactNode } from 'react';
import { parseQuoteBaht, quoteInputValue } from '../domain/format.ts';
import { STATUS_LABELS } from '../domain/labels.ts';
import {
  MAX_STAFF_NOTE_CHARS,
  textLength,
  type IntakeDetail,
  type StatusChangeRequest,
} from '../domain/staff.ts';
import type { StaffApi } from '../infrastructure/api-client.ts';
import { Button, FieldError, Notice } from './components/controls.tsx';
import { statusFailureText, type FailureText } from './messages.ts';

interface Errors {
  readonly status?: string;
  readonly quote?: string;
  readonly note?: string;
}

const QUOTE_ERRORS = {
  empty: 'ใส่ราคาที่เสนอ',
  malformed: 'ใส่เป็นตัวเลข ทศนิยมไม่เกิน 2 ตำแหน่ง',
  out_of_range: 'ราคานี้ไม่อยู่ในช่วงที่รับได้',
} as const;

/** What the form would send, or why it cannot yet. */
export function buildStatusChange(
  detail: IntakeDetail,
  input: { readonly status: IntakeStatus | ''; readonly quote: string; readonly note: string },
):
  | { readonly ok: true; readonly change: StatusChangeRequest }
  | { readonly ok: false; readonly errors: Errors } {
  const errors: { status?: string; quote?: string; note?: string } = {};
  let quoteSatang: number | undefined;
  if (input.status === '') errors.status = 'เลือกสถานะก่อน';
  if (input.status === 'quoted') {
    const quote = parseQuoteBaht(input.quote);
    if (quote.ok) quoteSatang = quote.satang;
    else errors.quote = QUOTE_ERRORS[quote.reason];
  }
  const note = input.note.trim();
  if (textLength(note) > MAX_STAFF_NOTE_CHARS) errors.note = 'บันทึกยาวเกิน 2,000 ตัวอักษร';
  if (input.status === '' || Object.keys(errors).length > 0) return { ok: false, errors };
  // The note is sent only when it changed: a missing note leaves it as it is; blank clears it.
  const noteChanged = note !== (detail.staffNote ?? '');
  return {
    ok: true,
    change: {
      status: input.status,
      ...(quoteSatang === undefined ? {} : { quoteSatang }),
      ...(noteChanged ? { note: note === '' ? null : note } : {}),
    },
  };
}

/** Managers move a survey along the lifecycle; only the moves the domain allows are offered. */
export function StatusForm({
  api,
  detail,
  onSaved,
}: {
  readonly api: StaffApi;
  readonly detail: IntakeDetail;
  readonly onSaved: (detail: IntakeDetail) => void;
}): ReactNode {
  const id = useId();
  const options = nextStatuses(detail.status);
  const [status, setStatus] = useState<IntakeStatus | ''>('');
  const [quote, setQuote] = useState(
    detail.quoteSatang === null ? '' : quoteInputValue(detail.quoteSatang),
  );
  const [note, setNote] = useState(detail.staffNote ?? '');
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState<FailureText | null>(null);
  const [busy, setBusy] = useState(false);

  if (options.length === 0) {
    return <p className="muted">งานนี้ปิดแล้ว เปลี่ยนสถานะต่อไม่ได้</p>;
  }

  const save = (): void => {
    const built = buildStatusChange(detail, { status, quote, note });
    setFailure(null);
    if (!built.ok) {
      setErrors(built.errors);
      return;
    }
    setErrors({});
    setBusy(true);
    void api.changeStatus(detail.referenceCode, built.change).then((result) => {
      setBusy(false);
      if (result.ok) onSaved(result.value);
      else setFailure(statusFailureText(result.error));
    });
  };

  const noteLength = textLength(note.trim());
  return (
    <form
      className="form"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <div className="field">
        <label className="field__label" htmlFor={`${id}-status`}>
          สถานะใหม่
        </label>
        <select
          id={`${id}-status`}
          className="input"
          value={status}
          aria-invalid={errors.status !== undefined}
          aria-describedby={errors.status === undefined ? undefined : `${id}-status-error`}
          onChange={(event) => {
            const value = options.find((option) => option === event.target.value);
            setStatus(value ?? '');
          }}
        >
          <option value="">เลือกสถานะ</option>
          {options.map((option) => (
            <option key={option} value={option}>
              {option === detail.status
                ? `${STATUS_LABELS[option]} (แก้ราคา)`
                : STATUS_LABELS[option]}
            </option>
          ))}
        </select>
        <FieldError id={`${id}-status-error`} message={errors.status} />
      </div>

      {status === 'quoted' ? (
        <div className="field">
          <label className="field__label" htmlFor={`${id}-quote`}>
            ราคาที่เสนอ (บาท)
          </label>
          <input
            id={`${id}-quote`}
            className="input"
            inputMode="decimal"
            autoComplete="off"
            value={quote}
            aria-invalid={errors.quote !== undefined}
            aria-describedby={errors.quote === undefined ? undefined : `${id}-quote-error`}
            onChange={(event) => {
              setQuote(event.target.value);
            }}
          />
          <FieldError id={`${id}-quote-error`} message={errors.quote} />
        </div>
      ) : null}

      <div className="field">
        <label className="field__label" htmlFor={`${id}-note`}>
          บันทึกทีมงาน <span className="muted">(ไม่บังคับ)</span>
        </label>
        <textarea
          id={`${id}-note`}
          className="input input--area"
          rows={3}
          value={note}
          aria-invalid={errors.note !== undefined}
          aria-describedby={`${id}-note-count${errors.note === undefined ? '' : ` ${id}-note-error`}`}
          onChange={(event) => {
            setNote(event.target.value);
          }}
        />
        <p
          id={`${id}-note-count`}
          className={
            noteLength > MAX_STAFF_NOTE_CHARS ? 'field__count field__count--over' : 'field__count'
          }
        >
          {noteLength}/{MAX_STAFF_NOTE_CHARS}
        </p>
        <FieldError id={`${id}-note-error`} message={errors.note} />
      </div>

      {failure === null ? null : (
        <Notice tone="error" title={failure.title}>
          <p>{failure.message}</p>
        </Notice>
      )}

      <Button type="submit" busy={busy}>
        บันทึก
      </Button>
    </form>
  );
}
