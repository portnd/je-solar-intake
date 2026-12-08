import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { bangkokDay } from './bangkok-day.js';

describe('bangkokDay', () => {
  it.each([
    ['2026-12-09T03:00:00Z', '2026-12-09'],
    ['2026-12-08T16:59:59.999Z', '2026-12-08'],
    ['2026-12-08T17:00:00Z', '2026-12-09'],
    ['2026-12-31T17:30:00Z', '2027-01-01'],
    ['1969-12-31T18:00:00Z', '1970-01-01'],
  ])('dates %s as %s in Bangkok', (instant, iso) => {
    expect(bangkokDay(new Date(instant)).iso).toBe(iso);
  });

  it('starts the day at Bangkok midnight (17:00 UTC) and ends 24 hours later', () => {
    const day = bangkokDay(new Date('2026-12-09T03:00:00Z'));
    expect(day.start.toISOString()).toBe('2026-12-08T17:00:00.000Z');
    expect(day.end.toISOString()).toBe('2026-12-09T17:00:00.000Z');
  });

  it('always contains the instant it was asked about', () => {
    fc.assert(
      fc.property(fc.integer({ min: -2e12, max: 4e12 }), (ms) => {
        const day = bangkokDay(new Date(ms));
        expect(day.start.getTime()).toBeLessThanOrEqual(ms);
        expect(day.end.getTime()).toBeGreaterThan(ms);
        expect(day.end.getTime() - day.start.getTime()).toBe(86_400_000);
      }),
    );
  });
});
