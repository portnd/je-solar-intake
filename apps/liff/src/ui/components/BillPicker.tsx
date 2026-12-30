import { useId, useState, type ReactNode } from 'react';
import {
  BILL_RANGES,
  billRangeOf,
  formatBillBaht,
  parseBillBaht,
  type BillRange,
} from '../../domain/money.ts';

/**
 * The bill in two touches: tap a range, then slide within it. The slider starts in the middle of
 * the range, away from the screen's edges, and that middle already counts as an answer.
 */
export function BillPicker({
  labelledBy,
  billBaht,
  onChange,
}: {
  readonly labelledBy: string;
  /** What the box holds; the picker follows a typed amount. */
  readonly billBaht: string;
  readonly onChange: (billBaht: string) => void;
}): ReactNode {
  const id = useId();
  // Kept so that sliding to an end shared by two ranges does not jump to the other one.
  const [tapped, setTapped] = useState<BillRange | null>(null);
  const parsed = parseBillBaht(billBaht);
  const baht = parsed.ok ? parsed.satang / 100 : null;
  const range = baht === null ? null : billRangeOf(baht, tapped);
  return (
    <>
      <div className="bill__ranges" role="group" aria-labelledby={labelledBy}>
        {BILL_RANGES.map((option) => (
          <button
            key={option.label}
            type="button"
            className="bill__range"
            aria-pressed={option === range}
            onClick={() => {
              if (option === range) return;
              setTapped(option);
              onChange(formatBillBaht(option.start));
            }}
          >
            {option.label}
          </button>
        ))}
      </div>
      {range === null || baht === null ? null : (
        <div className="bill__adjust">
          <label htmlFor={`${id}-slider`}>เลื่อนเพื่อปรับยอด</label>
          <p className="bill__readout" aria-hidden="true">
            <span className="bill__amount">{formatBillBaht(baht)}</span> บาท/เดือน
          </p>
          <input
            id={`${id}-slider`}
            className="bill__slider"
            type="range"
            min={range.min}
            max={range.max}
            step={range.step}
            value={Math.min(range.max, Math.max(range.min, baht))}
            aria-valuetext={`${formatBillBaht(baht)} บาทต่อเดือน`}
            onChange={(event) => {
              setTapped(range);
              onChange(formatBillBaht(Number(event.target.value)));
            }}
          />
          <div className="bill__scale" aria-hidden="true">
            <span>{formatBillBaht(range.min)}</span>
            <span>{formatBillBaht(range.max)}</span>
          </div>
        </div>
      )}
    </>
  );
}
