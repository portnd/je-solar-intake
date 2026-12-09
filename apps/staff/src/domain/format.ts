import { MAX_QUOTE_SATANG, type UsageKind } from '@je-solar/domain/contract';
import { SYSTEM_LABELS } from './labels.ts';
import type { EstimateResult } from './staff.ts';

/**
 * Money and time on screen. Money arrives as integer satang and leaves as integer satang
 * (ENGINEERING_STANDARDS §3: no floats); times arrive in UTC and show in Bangkok time.
 */

const BAHT_FORMAT = new Intl.NumberFormat('th-TH', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

/** Baht with thousands separators; satang only when there are any (`159,000.50`). */
export function formatBaht(satang: number): string {
  const whole = Math.trunc(satang / 100);
  const rest = Math.abs(satang % 100);
  // Built from integers so no float rounding can shift a satang.
  return rest === 0
    ? BAHT_FORMAT.format(whole)
    : `${BAHT_FORMAT.format(whole)}.${String(rest).padStart(2, '0')}`;
}

export function formatBahtRange(range: { readonly low: number; readonly high: number }): string {
  return range.low === range.high
    ? `${formatBaht(range.low)} บาท`
    : `${formatBaht(range.low)}–${formatBaht(range.high)} บาท`;
}

/** "5.5 kW" from watts; one decimal at most, no trailing ".0". */
export function formatKw(watt: number): string {
  return `${String(Math.round(watt / 100) / 10)} kW`;
}

const DATE_TIME = new Intl.DateTimeFormat('th-TH', {
  timeZone: 'Asia/Bangkok',
  day: 'numeric',
  month: 'short',
  year: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/**
 * An instant as Thai staff write it, in Bangkok time: `9 ธ.ค. 69 14:05` (Buddhist-era year).
 * Built from parts so the layout does not depend on the browser's ICU punctuation.
 */
export function formatThaiDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const part = (type: Intl.DateTimeFormatPartTypes): string =>
    DATE_TIME.formatToParts(date).find((p) => p.type === type)?.value ?? '';
  return `${part('day')} ${part('month')} ${part('year')} ${part('hour')}:${part('minute')}`;
}

/** The monthly bill as the list shows it, or what the customer chose instead of a number. */
export function billText(usageKind: UsageKind, billAmountSatang: number | null): string {
  if (billAmountSatang !== null) return `${formatBaht(billAmountSatang)} บาท/เดือน`;
  switch (usageKind) {
    case 'bill_photo':
      return 'ส่งรูปบิลในแชต';
    case 'unsure':
      return 'ไม่แน่ใจ';
    case 'pea_lookup':
      return 'ดึงข้อมูลจาก PEA';
    case 'bill_amount':
      return '—';
  }
}

/** One line for the list: size and price range, or that there is no price yet. */
export function estimateText(estimate: EstimateResult): string {
  if (estimate.kind !== 'estimate') return 'ยังไม่มีราคา';
  return `${formatKw(estimate.watt)} ${SYSTEM_LABELS[estimate.systemType]} · ${formatBahtRange(estimate.priceSatang)}`;
}

/** Google Maps at the customer's pin. Numbers only, so nothing else can enter the address. */
export function mapsUrl(location: { readonly lat: number; readonly lng: number }): string {
  return `https://www.google.com/maps?q=${String(location.lat)},${String(location.lng)}`;
}

export type QuoteParse =
  | { readonly ok: true; readonly satang: number }
  | { readonly ok: false; readonly reason: 'empty' | 'malformed' | 'out_of_range' };

/**
 * A quote as staff type it, in baht: thousands separators and spaces allowed, at most two decimal
 * places. Converted to satang by string arithmetic, never through a float.
 */
export function parseQuoteBaht(raw: string): QuoteParse {
  const compact = raw.replaceAll(',', '').replaceAll(' ', '').trim();
  if (compact === '') return { ok: false, reason: 'empty' };
  const match = /^(?<baht>\d{1,12})(?:\.(?<satang>\d{1,2}))?$/u.exec(compact);
  if (match?.groups === undefined) return { ok: false, reason: 'malformed' };
  const baht = Number(match.groups['baht']);
  const satang = Number((match.groups['satang'] ?? '').padEnd(2, '0'));
  const total = baht * 100 + satang;
  if (total < 1 || total > MAX_QUOTE_SATANG) return { ok: false, reason: 'out_of_range' };
  return { ok: true, satang: total };
}

/** What the quote box shows for a stored quote: plain baht, no separators, satang if any. */
export function quoteInputValue(satang: number): string {
  const rest = satang % 100;
  return rest === 0
    ? String(satang / 100)
    : `${String(Math.trunc(satang / 100))}.${String(rest).padStart(2, '0')}`;
}

/** Months as Thai years and months, e.g. "5 ปี 7 เดือน" (the customer page's wording). */
export function formatMonths(months: number): string {
  const years = Math.floor(months / 12);
  const rest = months % 12;
  if (years === 0) return `${String(rest)} เดือน`;
  if (rest === 0) return `${String(years)} ปี`;
  return `${String(years)} ปี ${String(rest)} เดือน`;
}

/** The payback range; a `null` end means the saving never covers the price in the model. */
export function formatPayback(range: {
  readonly low: number | null;
  readonly high: number | null;
}): string {
  if (range.low === null) return 'ไม่คืนทุน';
  if (range.high === null) return `ตั้งแต่ ${formatMonths(range.low)} ขึ้นไป`;
  if (range.low === range.high) return formatMonths(range.low);
  return `${formatMonths(range.low)} – ${formatMonths(range.high)}`;
}

const WHOLE = new Intl.NumberFormat('th-TH', { maximumFractionDigits: 0 });

/** A whole number with thousands separators (`1,257`). */
export function formatCount(value: number): string {
  return WHOLE.format(value);
}

/**
 * A baht range rounded to whole baht, as the customer page shows an estimate
 * (`1,638–1,907 บาท`).
 */
export function formatWholeBahtRange(range: {
  readonly low: number;
  readonly high: number;
}): string {
  const low = WHOLE.format(Math.round(range.low / 100));
  const high = WHOLE.format(Math.round(range.high / 100));
  return low === high ? `${low} บาท` : `${low}–${high} บาท`;
}
