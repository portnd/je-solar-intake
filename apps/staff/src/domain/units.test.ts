import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { DECIMALS, formatScaled, parseScaled } from './units.ts';

const LARGEST = 999_999_999_999_999; // 15 digits: the most the parser takes

describe('parseScaled', () => {
  it('converts typed units to integers without float error', () => {
    expect(parseScaled('4.2218', DECIMALS.bahtPerKwh)).toEqual({ ok: true, value: 42_218 });
    expect(parseScaled('3.2484', DECIMALS.bahtPerKwh)).toEqual({ ok: true, value: 32_484 });
    expect(parseScaled('24.62', DECIMALS.baht)).toEqual({ ok: true, value: 2_462 });
    expect(parseScaled('0.29', DECIMALS.baht)).toEqual({ ok: true, value: 29 });
    expect(parseScaled('5.5', DECIMALS.kilo)).toEqual({ ok: true, value: 5_500 });
    expect(parseScaled('7', DECIMALS.percent)).toEqual({ ok: true, value: 700 });
    expect(parseScaled('580', DECIMALS.whole)).toEqual({ ok: true, value: 580 });
  });

  it('takes thousands separators, spaces and leading zeros', () => {
    expect(parseScaled(' 1,590,000.5 ', DECIMALS.baht)).toEqual({ ok: true, value: 159_000_050 });
    expect(parseScaled('007.50', DECIMALS.baht)).toEqual({ ok: true, value: 750 });
    expect(parseScaled('0', DECIMALS.baht)).toEqual({ ok: true, value: 0 });
  });

  it('takes a minus sign only where allowed, and never gives -0', () => {
    expect(parseScaled('-0.1972', DECIMALS.bahtPerKwh, { signed: true })).toEqual({
      ok: true,
      value: -1_972,
    });
    expect(parseScaled('-0.00', DECIMALS.bahtPerKwh, { signed: true })).toEqual({
      ok: true,
      value: 0,
    });
    expect(parseScaled('-1', DECIMALS.baht)).toEqual({ ok: false, reason: 'malformed' });
  });

  it('says why a box cannot be read', () => {
    expect(parseScaled('', DECIMALS.baht)).toEqual({ ok: false, reason: 'empty' });
    expect(parseScaled(' , ', DECIMALS.baht)).toEqual({ ok: false, reason: 'empty' });
    for (const raw of ['abc', '1.2.3', '.5', '5.', '1e3', '+1', '๑๒', '--1', '1-']) {
      expect({ raw, result: parseScaled(raw, DECIMALS.baht, { signed: true }) }).toEqual({
        raw,
        result: { ok: false, reason: 'malformed' },
      });
    }
    expect(parseScaled('4.22181', DECIMALS.bahtPerKwh)).toEqual({
      ok: false,
      reason: 'too_precise',
    });
    expect(parseScaled('1.5', DECIMALS.whole)).toEqual({ ok: false, reason: 'too_precise' });
    expect(parseScaled('10000000000000', DECIMALS.baht)).toEqual({
      ok: false,
      reason: 'too_large',
    });
  });
});

describe('formatScaled', () => {
  it('shows the typed unit with no trailing zeros', () => {
    expect(formatScaled(42_218, DECIMALS.bahtPerKwh)).toBe('4.2218');
    expect(formatScaled(22_000, DECIMALS.bahtPerKwh)).toBe('2.2');
    expect(formatScaled(2_462, DECIMALS.baht)).toBe('24.62');
    expect(formatScaled(700, DECIMALS.percent)).toBe('7');
    expect(formatScaled(5, DECIMALS.baht)).toBe('0.05');
    expect(formatScaled(0, DECIMALS.kilo)).toBe('0');
    expect(formatScaled(-1_972, DECIMALS.bahtPerKwh)).toBe('-0.1972');
    expect(formatScaled(580, DECIMALS.whole)).toBe('580');
  });
});

describe('round trips', () => {
  const decimals = fc.constantFrom(...Object.values(DECIMALS));

  it('reads back every integer it shows', () => {
    fc.assert(
      fc.property(fc.integer({ min: -LARGEST, max: LARGEST }), decimals, (value, places) => {
        expect(parseScaled(formatScaled(value, places), places, { signed: true })).toEqual({
          ok: true,
          value,
        });
      }),
    );
  });

  it('shows every decimal it reads the way it was meant', () => {
    fc.assert(
      fc.property(
        fc.bigInt({ min: 0n, max: 99_999_999_999n }),
        fc.integer({ min: 0, max: 4 }),
        (whole, places) => {
          const fraction = places === 0 ? '' : `.${'7'.repeat(places)}`;
          const typed = `${whole.toString()}${fraction}`;
          const parsed = parseScaled(typed, 4);
          if (!parsed.ok) throw new Error(`could not read ${typed}`);
          expect(formatScaled(parsed.value, 4)).toBe(typed);
          // Exact: the integer equals the decimal times 10^4, digit for digit.
          expect(BigInt(parsed.value)).toBe(
            whole * 10_000n + BigInt('7'.repeat(places).padEnd(4, '0')),
          );
        },
      ),
    );
  });
});
