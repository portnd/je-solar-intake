import { describe, expect, it } from 'vitest';
import { failureText, formatWait } from './messages.ts';

describe('formatWait', () => {
  it('rounds up to seconds, minutes or hours', () => {
    expect(formatWait(0)).toBe('1 วินาที');
    expect(formatWait(30)).toBe('30 วินาที');
    expect(formatWait(61)).toBe('2 นาที');
    expect(formatWait(3600)).toBe('ประมาณ 1 ชั่วโมง');
    expect(formatWait(20_000)).toBe('ประมาณ 6 ชั่วโมง');
  });
});

describe('failureText', () => {
  it('has words for every failure', () => {
    expect(failureText({ kind: 'unavailable' }).title).toBe('เชื่อมต่อระบบไม่สำเร็จ');
    expect(failureText({ kind: 'rate_limited', retryAfterSeconds: 90 }).message).toBe(
      'กรุณารอ 2 นาที แล้วลองอีกครั้ง',
    );
    expect(failureText({ kind: 'rate_limited', retryAfterSeconds: null }).message).toBe(
      'กรุณารอสักครู่แล้วลองอีกครั้ง',
    );
    expect(failureText({ kind: 'unauthenticated' }).title).toContain('LINE');
    expect(failureText({ kind: 'validation', field: null }).title).toBe('ข้อมูลบางส่วนไม่ถูกต้อง');
    expect(failureText({ kind: 'unexpected', status: 500 }).title).toBe('เกิดข้อผิดพลาดที่ไม่คาดคิด');
  });
});
