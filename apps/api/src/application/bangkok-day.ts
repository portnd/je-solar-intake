/**
 * Calendar days in Thailand (UTC+7 all year, no daylight saving). Survey dates, "today" and the
 * daily submit limit all use the Bangkok day, never the server's or the phone's time zone.
 */
const OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface BangkokDay {
  /** `YYYY-MM-DD`. */
  readonly iso: string;
  /** The instant the day began (Bangkok midnight). */
  readonly start: Date;
  /** The instant the next day begins. */
  readonly end: Date;
}

export function bangkokDay(now: Date): BangkokDay {
  const local = now.getTime() + OFFSET_MS;
  const startLocal = local - (((local % DAY_MS) + DAY_MS) % DAY_MS);
  return {
    iso: new Date(startLocal).toISOString().slice(0, 10),
    start: new Date(startLocal - OFFSET_MS),
    end: new Date(startLocal - OFFSET_MS + DAY_MS),
  };
}
