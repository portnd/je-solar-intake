import { describe, expect, it } from 'vitest';
import { ENROLMENT_CODE, textLength } from './staff.ts';

describe('textLength', () => {
  it('counts code points, as the API does', () => {
    expect(textLength('abc')).toBe(3);
    expect(textLength('😀')).toBe(1);
    expect(textLength('น้ำ')).toBe(3);
  });
});

describe('ENROLMENT_CODE', () => {
  it('matches 43 base64url characters only', () => {
    expect(ENROLMENT_CODE.test('A'.repeat(43))).toBe(true);
    expect(ENROLMENT_CODE.test('a_-0'.repeat(10) + 'abc')).toBe(true);
    expect(ENROLMENT_CODE.test('A'.repeat(42))).toBe(false);
    expect(ENROLMENT_CODE.test('A'.repeat(42) + '=')).toBe(false);
  });
});
