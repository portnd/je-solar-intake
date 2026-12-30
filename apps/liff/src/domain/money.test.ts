import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  BILL_CHOICES,
  MAX_BILL_BAHT,
  formatBillBaht,
  formatBaht,
  formatBahtRange,
  formatKw,
  formatMonths,
  formatPayback,
  parseBillBaht,
} from './money.ts';

describe('parseBillBaht', () => {
  it('reads whole baht with commas and spaces and converts to satang', () => {
    expect(parseBillBaht('2,500')).toEqual({ ok: true, satang: 250_000 });
    expect(parseBillBaht(' 1 200 ')).toEqual({ ok: true, satang: 120_000 });
    expect(parseBillBaht('1')).toEqual({ ok: true, satang: 100 });
    expect(parseBillBaht('1,000,000')).toEqual({ ok: true, satang: 100_000_000 });
  });

  it('refuses empty, fractional, negative and non-numeric input', () => {
    expect(parseBillBaht('')).toEqual({ ok: false, reason: 'empty' });
    expect(parseBillBaht(' , ')).toEqual({ ok: false, reason: 'empty' });
    expect(parseBillBaht('2500.50')).toEqual({ ok: false, reason: 'not_whole' });
    expect(parseBillBaht('-5')).toEqual({ ok: false, reason: 'not_whole' });
    expect(parseBillBaht('๒๕๐๐')).toEqual({ ok: false, reason: 'not_whole' });
    expect(parseBillBaht('1e5')).toEqual({ ok: false, reason: 'not_whole' });
  });

  it('refuses amounts outside 1 to 1,000,000 baht', () => {
    expect(parseBillBaht('0')).toEqual({ ok: false, reason: 'out_of_range' });
    expect(parseBillBaht('1000001')).toEqual({ ok: false, reason: 'out_of_range' });
  });

  it('accepts every whole amount in range as exactly baht × 100 (property)', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: MAX_BILL_BAHT }), (baht) => {
        expect(parseBillBaht(baht.toLocaleString('en-US'))).toEqual({
          ok: true,
          satang: baht * 100,
        });
      }),
    );
  });
});

describe('formatting', () => {
  it('formats satang as whole baht with separators', () => {
    expect(formatBaht(12_000_000)).toBe('120,000');
    expect(formatBaht(162_250)).toBe('1,623');
  });

  it('formats a range, collapsing equal ends', () => {
    expect(formatBahtRange({ low: 12_000_000, high: 14_000_000 })).toBe('120,000–140,000 บาท');
    expect(formatBahtRange({ low: 500, high: 500 })).toBe('5 บาท');
  });

  it('formats kilowatts with at most one decimal', () => {
    expect(formatKw(5000)).toBe('5 kW');
    expect(formatKw(5500)).toBe('5.5 kW');
    expect(formatKw(3340)).toBe('3.3 kW');
  });

  it('formats months as years and months', () => {
    expect(formatMonths(7)).toBe('7 เดือน');
    expect(formatMonths(24)).toBe('2 ปี');
    expect(formatMonths(67)).toBe('5 ปี 7 เดือน');
  });

  it('formats payback ranges, open ends and the never case', () => {
    expect(formatPayback({ low: 67, high: 87 })).toBe('5 ปี 7 เดือน – 7 ปี 3 เดือน');
    expect(formatPayback({ low: 60, high: 60 })).toBe('5 ปี');
    expect(formatPayback({ low: 60, high: null })).toBe('ตั้งแต่ 5 ปี ขึ้นไป');
    expect(formatPayback({ low: null, high: null })).toBeNull();
  });
});

describe('the bill buttons', () => {
  it('rise in order and each reads back as the same amount', () => {
    expect([...BILL_CHOICES].sort((a, b) => a - b)).toEqual([...BILL_CHOICES]);
    for (const baht of BILL_CHOICES) {
      expect(parseBillBaht(formatBillBaht(baht))).toEqual({ ok: true, satang: baht * 100 });
    }
    expect(formatBillBaht(10_000)).toBe('10,000');
  });
});
