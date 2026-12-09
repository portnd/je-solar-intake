import { MAX_BILL_SATANG } from '@je-solar/domain/contract';

/** Money on screen: integer satang in, whole baht out (ENGINEERING_STANDARDS §3: no floats). */

export const MIN_BILL_BAHT = 1;
export const MAX_BILL_BAHT = MAX_BILL_SATANG / 100;

const BAHT_FORMAT = new Intl.NumberFormat('th-TH', { maximumFractionDigits: 0 });

/** Whole baht with thousands separators, rounded to the nearest baht. */
export function formatBaht(satang: number): string {
  return BAHT_FORMAT.format(Math.round(satang / 100));
}

export function formatBahtRange(range: { readonly low: number; readonly high: number }): string {
  return range.low === range.high
    ? `${formatBaht(range.low)} บาท`
    : `${formatBaht(range.low)}–${formatBaht(range.high)} บาท`;
}

export type BillParse =
  | { readonly ok: true; readonly satang: number }
  | { readonly ok: false; readonly reason: 'empty' | 'not_whole' | 'out_of_range' };

/**
 * Reads what a customer types as a monthly bill: whole baht, commas and spaces allowed,
 * 1 to 1,000,000. Converts to satang for the API.
 */
export function parseBillBaht(raw: string): BillParse {
  const compact = raw.replaceAll(',', '').replaceAll(' ', '').trim();
  if (compact === '') return { ok: false, reason: 'empty' };
  if (!/^\d{1,9}$/u.test(compact)) return { ok: false, reason: 'not_whole' };
  const baht = Number(compact);
  if (baht < MIN_BILL_BAHT || baht > MAX_BILL_BAHT) return { ok: false, reason: 'out_of_range' };
  return { ok: true, satang: baht * 100 };
}

/** "5.5 kW" from watts; one decimal at most, no trailing ".0". */
export function formatKw(watt: number): string {
  const kw = Math.round(watt / 100) / 10;
  return `${String(kw)} kW`;
}

/** Payback in months as Thai years and months, e.g. "5 ปี 7 เดือน". */
export function formatMonths(months: number): string {
  const years = Math.floor(months / 12);
  const rest = months % 12;
  if (years === 0) return `${String(rest)} เดือน`;
  if (rest === 0) return `${String(years)} ปี`;
  return `${String(years)} ปี ${String(rest)} เดือน`;
}

/** The payback range; `null` ends mean the saving never covers the price within the model. */
export function formatPayback(range: {
  readonly low: number | null;
  readonly high: number | null;
}): string | null {
  if (range.low === null) return null;
  if (range.high === null) return `ตั้งแต่ ${formatMonths(range.low)} ขึ้นไป`;
  if (range.low === range.high) return formatMonths(range.low);
  return `${formatMonths(range.low)} – ${formatMonths(range.high)}`;
}

/**
 * The bill slider covers most homes; a bigger bill is typed in the box under it. Steps of 100 baht
 * are finer than the estimate needs.
 */
export const BILL_SLIDER = { min: 500, max: 20_000, step: 100, start: 2_500 } as const;

/** Where the slider sits for what the box holds: the typed bill, clamped, or the start if none. */
export function billSliderPosition(raw: string): number {
  const bill = parseBillBaht(raw);
  if (!bill.ok) return BILL_SLIDER.start;
  return Math.min(BILL_SLIDER.max, Math.max(BILL_SLIDER.min, bill.satang / 100));
}

/** What the box shows after the slider moves: whole baht with thousands separators. */
export function billFromSlider(baht: number): string {
  return Math.round(baht).toLocaleString('en-US');
}
