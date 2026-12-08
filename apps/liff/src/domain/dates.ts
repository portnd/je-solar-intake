import { MAX_SURVEY_DAYS_AHEAD } from '@je-solar/domain/contract';

/**
 * Calendar dates for the survey picker. "Today" is the Bangkok date the API sends in its config,
 * never the phone's clock: a phone set to the wrong day must not offer dates the API refuses.
 * Dates are handled as UTC midnights so no device time zone can shift them.
 */

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/u;
const DAY_MS = 86_400_000;

function utcTime(iso: string): number | null {
  const match = ISO_DATE.exec(iso);
  if (match === null) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const time = Date.UTC(year, month - 1, day);
  return new Date(time).toISOString().slice(0, 10) === iso ? time : null;
}

/** True for a real `YYYY-MM-DD` date. */
export function isIsoDate(iso: string): boolean {
  return utcTime(iso) !== null;
}

/** The selectable dates: tomorrow to `daysAhead` days after `todayIso` (capped by the contract). */
export function surveyDateOptions(todayIso: string, daysAhead: number): string[] {
  const today = utcTime(todayIso);
  if (today === null) throw new Error(`surveyDateOptions needs a valid date, got ${todayIso}`);
  const count = Math.max(0, Math.min(Math.trunc(daysAhead), MAX_SURVEY_DAYS_AHEAD));
  return Array.from({ length: count }, (_, index) =>
    new Date(today + (index + 1) * DAY_MS).toISOString().slice(0, 10),
  );
}

const LONG_FORMAT = new Intl.DateTimeFormat('th-TH', {
  timeZone: 'UTC',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
const WEEKDAY_FORMAT = new Intl.DateTimeFormat('th-TH', { timeZone: 'UTC', weekday: 'short' });
const MONTH_FORMAT = new Intl.DateTimeFormat('th-TH', { timeZone: 'UTC', month: 'short' });

function asDate(iso: string): Date {
  const time = utcTime(iso);
  if (time === null) throw new Error(`Not a date: ${iso}`);
  return new Date(time);
}

/** "เสาร์ 12 ธ.ค. 2569": weekday, day, month and Buddhist-era year. */
export function thaiDateLabel(iso: string): string {
  return LONG_FORMAT.format(asDate(iso));
}

/** The parts the date chips show on three lines. */
export function thaiDateParts(iso: string): {
  readonly weekday: string;
  readonly day: string;
  readonly month: string;
} {
  const date = asDate(iso);
  return {
    weekday: WEEKDAY_FORMAT.format(date),
    day: String(date.getUTCDate()),
    month: MONTH_FORMAT.format(date),
  };
}
