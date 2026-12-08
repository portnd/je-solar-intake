import fc from 'fast-check';
import { MAX_SURVEY_DAYS_AHEAD } from '@je-solar/domain/contract';
import { describe, expect, it } from 'vitest';
import { isIsoDate, surveyDateOptions, thaiDateLabel, thaiDateParts } from './dates.ts';

describe('surveyDateOptions', () => {
  it('runs from tomorrow to the given number of days ahead', () => {
    const dates = surveyDateOptions('2026-12-09', 60);
    expect(dates).toHaveLength(60);
    expect(dates[0]).toBe('2026-12-10');
    expect(dates.at(-1)).toBe('2027-02-07');
  });

  it('crosses month, year and leap-day boundaries', () => {
    expect(surveyDateOptions('2027-12-31', 1)).toEqual(['2028-01-01']);
    expect(surveyDateOptions('2028-02-28', 2)).toEqual(['2028-02-29', '2028-03-01']);
  });

  it('never offers more than the contract allows, nor a negative count', () => {
    expect(surveyDateOptions('2026-12-09', 400)).toHaveLength(MAX_SURVEY_DAYS_AHEAD);
    expect(surveyDateOptions('2026-12-09', -3)).toEqual([]);
  });

  it('refuses an invalid today', () => {
    expect(() => surveyDateOptions('2026-02-30', 5)).toThrow(/valid date/u);
  });

  it('gives consecutive real dates for any today (property)', () => {
    fc.assert(
      fc.property(
        fc.date({
          min: new Date('2000-01-01T00:00:00Z'),
          max: new Date('2100-01-01T00:00:00Z'),
          noInvalidDate: true,
        }),
        fc.integer({ min: 0, max: 60 }),
        (date, days) => {
          const dates = surveyDateOptions(date.toISOString().slice(0, 10), days);
          expect(dates).toHaveLength(days);
          expect(dates.every(isIsoDate)).toBe(true);
          const gaps = dates
            .slice(1)
            .map((iso, index) => Date.parse(iso) - Date.parse(dates[index] ?? ''));
          expect(gaps.every((gap) => gap === 86_400_000)).toBe(true);
        },
      ),
    );
  });
});

describe('isIsoDate', () => {
  it('accepts real dates only', () => {
    expect(isIsoDate('2026-12-09')).toBe(true);
    expect(isIsoDate('2026-02-29')).toBe(false);
    expect(isIsoDate('2026-1-9')).toBe(false);
    expect(isIsoDate('yesterday')).toBe(false);
  });
});

describe('Thai labels', () => {
  it('shows weekday, day, month and Buddhist-era year', () => {
    expect(thaiDateLabel('2026-12-12')).toBe('เสาร์ 12 ธ.ค. 2569');
  });

  it('splits the parts for the date chips', () => {
    expect(thaiDateParts('2026-12-14')).toEqual({ weekday: 'จันทร์', day: '14', month: 'ธ.ค.' });
  });

  it('refuses a malformed date', () => {
    expect(() => thaiDateLabel('12/12/2026')).toThrow(/Not a date/u);
  });
});
