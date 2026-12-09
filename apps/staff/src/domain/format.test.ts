import { MAX_QUOTE_SATANG } from '@je-solar/domain/contract';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ESTIMATE } from '../test/fixtures.ts';
import {
  billText,
  estimateText,
  formatBaht,
  formatBahtRange,
  formatCount,
  formatKw,
  formatMonths,
  formatPayback,
  formatThaiDateTime,
  formatWholeBahtRange,
  mapsUrl,
  parseQuoteBaht,
  quoteInputValue,
} from './format.ts';

describe('formatBaht', () => {
  it('shows whole baht with separators, and satang only when there are any', () => {
    expect(formatBaht(250_000)).toBe('2,500');
    expect(formatBaht(15_900_050)).toBe('159,000.50');
    expect(formatBaht(1)).toBe('0.01');
    expect(formatBaht(0)).toBe('0');
  });

  it('shows a range, or one price when both ends agree', () => {
    expect(formatBahtRange({ low: 12_000_000, high: 14_000_000 })).toBe('120,000–140,000 บาท');
    expect(formatBahtRange({ low: 12_000_000, high: 12_000_000 })).toBe('120,000 บาท');
  });

  it('shows kW with at most one decimal', () => {
    expect(formatKw(5000)).toBe('5 kW');
    expect(formatKw(5450)).toBe('5.5 kW');
  });
});

describe('formatThaiDateTime', () => {
  it('shows Bangkok time with a Buddhist-era year', () => {
    expect(formatThaiDateTime('2026-12-09T07:05:00.000Z')).toBe('9 ธ.ค. 69 14:05');
    // 17:30 UTC is already the next day in Bangkok.
    expect(formatThaiDateTime('2026-12-31T17:30:00.000Z')).toBe('1 ม.ค. 70 00:30');
  });

  it('leaves a value it cannot read as it is', () => {
    expect(formatThaiDateTime('not a date')).toBe('not a date');
  });
});

describe('billText', () => {
  it('shows the amount, or what the customer chose instead', () => {
    expect(billText('bill_amount', 250_000)).toBe('2,500 บาท/เดือน');
    expect(billText('pea_lookup', 180_000)).toBe('1,800 บาท/เดือน');
    expect(billText('bill_photo', null)).toBe('ส่งรูปบิลในแชต');
    expect(billText('unsure', null)).toBe('ไม่แน่ใจ');
    expect(billText('pea_lookup', null)).toBe('ดึงข้อมูลจาก PEA');
    expect(billText('bill_amount', null)).toBe('—');
  });
});

describe('estimateText', () => {
  it('shows size and price range, or that there is no price yet', () => {
    expect(estimateText(ESTIMATE)).toBe('5 kW ออนกริด · 120,000–140,000 บาท');
    expect(estimateText({ kind: 'unavailable', reason: 'no_usage' })).toBe('ยังไม่มีราคา');
  });
});

describe('mapsUrl', () => {
  it('points Google Maps at the pin', () => {
    expect(mapsUrl({ lat: 18.338188, lng: 99.542938 })).toBe(
      'https://www.google.com/maps?q=18.338188,99.542938',
    );
  });
});

describe('parseQuoteBaht', () => {
  it('reads baht with separators and up to two decimals as satang', () => {
    expect(parseQuoteBaht('159,000')).toEqual({ ok: true, satang: 15_900_000 });
    expect(parseQuoteBaht(' 159 000.5 ')).toEqual({ ok: true, satang: 15_900_050 });
    expect(parseQuoteBaht('0.01')).toEqual({ ok: true, satang: 1 });
    expect(parseQuoteBaht('1000000000')).toEqual({ ok: true, satang: MAX_QUOTE_SATANG });
  });

  it('refuses empty, malformed and out-of-range values', () => {
    expect(parseQuoteBaht('  ')).toEqual({ ok: false, reason: 'empty' });
    for (const raw of ['abc', '1.234', '-5', '1e5', '12.', '.5', '๑๐๐']) {
      expect({ raw, result: parseQuoteBaht(raw) }).toEqual({
        raw,
        result: { ok: false, reason: 'malformed' },
      });
    }
    expect(parseQuoteBaht('0')).toEqual({ ok: false, reason: 'out_of_range' });
    expect(parseQuoteBaht('1000000000.01')).toEqual({ ok: false, reason: 'out_of_range' });
  });

  it('round-trips every valid quote through the input box', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: MAX_QUOTE_SATANG }), (satang) => {
        expect(parseQuoteBaht(quoteInputValue(satang))).toEqual({ ok: true, satang });
        expect(parseQuoteBaht(formatBaht(satang))).toEqual({ ok: true, satang });
      }),
    );
  });
});

describe('formatPayback', () => {
  it('shows months as years and months, like the customer page', () => {
    expect(formatMonths(7)).toBe('7 เดือน');
    expect(formatMonths(24)).toBe('2 ปี');
    expect(formatMonths(67)).toBe('5 ปี 7 เดือน');
  });

  it('shows the range, an open end, or no payback', () => {
    expect(formatPayback({ low: 57, high: 75 })).toBe('4 ปี 9 เดือน – 6 ปี 3 เดือน');
    expect(formatPayback({ low: 60, high: 60 })).toBe('5 ปี');
    expect(formatPayback({ low: 60, high: null })).toBe('ตั้งแต่ 5 ปี ขึ้นไป');
    expect(formatPayback({ low: null, high: null })).toBe('ไม่คืนทุน');
  });
});

describe('formatWholeBahtRange', () => {
  it('rounds to whole baht like the customer page', () => {
    expect(formatWholeBahtRange({ low: 163_827, high: 190_667 })).toBe('1,638–1,907 บาท');
    expect(formatWholeBahtRange({ low: 13_900_000, high: 13_900_049 })).toBe('139,000 บาท');
    expect(formatCount(1_257)).toBe('1,257');
  });
});
