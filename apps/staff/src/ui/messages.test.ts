import { describe, expect, it } from 'vitest';
import type { ApiFailure } from '../infrastructure/api-client.ts';
import { failureText, formatWait, statusFailureText, teamFailureText } from './messages.ts';

describe('formatWait', () => {
  it('reads seconds, minutes and hours in Thai', () => {
    expect(formatWait(0.2)).toBe('1 วินาที');
    expect(formatWait(45)).toBe('45 วินาที');
    expect(formatWait(61)).toBe('2 นาที');
    expect(formatWait(7200)).toBe('ประมาณ 2 ชั่วโมง');
  });
});

describe('failureText', () => {
  it.each<[ApiFailure, string]>([
    [{ kind: 'unavailable' }, 'เชื่อมต่อไม่ได้'],
    [{ kind: 'rate_limited', retryAfterSeconds: null }, 'ขอถี่เกินไป'],
    [{ kind: 'unauthenticated' }, 'กำลังเข้าสู่ระบบใหม่'],
    [{ kind: 'forbidden', reason: 'not_staff' }, 'บัญชีนี้ไม่มีสิทธิ์แล้ว'],
    [{ kind: 'forbidden', reason: 'needs_manager' }, 'ต้องเป็นผู้ดูแล'],
    [{ kind: 'forbidden', reason: 'cannot_change_own_access' }, 'เปลี่ยนสิทธิ์ของตัวเองไม่ได้'],
    [{ kind: 'forbidden', reason: null }, 'ไม่มีสิทธิ์ทำรายการนี้'],
    // A reason that happens to name an Object property is still unknown.
    [{ kind: 'forbidden', reason: 'constructor' }, 'ไม่มีสิทธิ์ทำรายการนี้'],
    [{ kind: 'not_found' }, 'ไม่พบข้อมูล'],
    [{ kind: 'conflict', reason: 'already_staff' }, 'คนนี้อยู่ในทีมแล้ว'],
    [{ kind: 'conflict', reason: 'last_manager' }, 'ต้องมีผู้ดูแลอย่างน้อย 1 คน'],
    [{ kind: 'conflict', reason: null }, 'ทำรายการนี้ไม่ได้'],
    [{ kind: 'validation', field: null }, 'ข้อมูลไม่ถูกต้อง'],
    [{ kind: 'unexpected', status: 500 }, 'เกิดข้อผิดพลาด'],
  ])('names a failure in Thai (%#)', (failure, title) => {
    expect(failureText(failure).title).toBe(title);
  });

  it('says how long to wait when the API says', () => {
    expect(failureText({ kind: 'rate_limited', retryAfterSeconds: 30 }).message).toBe(
      'รอ 30 วินาที แล้วลองใหม่',
    );
  });
});

describe('statusFailureText', () => {
  it.each<[ApiFailure, string]>([
    [{ kind: 'validation', field: 'quoteSatang' }, 'ราคาที่เสนอไม่ถูกต้อง'],
    [{ kind: 'validation', field: 'note' }, 'บันทึกยาวเกินไป'],
    [{ kind: 'validation', field: 'status' }, 'เปลี่ยนเป็นสถานะนี้ไม่ได้'],
    [{ kind: 'validation', field: 'body' }, 'ข้อมูลไม่ถูกต้อง'],
    [{ kind: 'not_found' }, 'ไม่พบงานนี้แล้ว'],
    [{ kind: 'forbidden', reason: 'needs_manager' }, 'ต้องเป็นผู้ดูแล'],
  ])('explains a refused status change (%#)', (failure, title) => {
    expect(statusFailureText(failure).title).toBe(title);
  });
});

describe('teamFailureText', () => {
  it.each<[ApiFailure, string]>([
    [{ kind: 'validation', field: 'code' }, 'รหัสไม่ถูกต้อง'],
    [{ kind: 'validation', field: 'label' }, 'ชื่อไม่ถูกต้อง'],
    [{ kind: 'validation', field: 'role' }, 'ข้อมูลไม่ถูกต้อง'],
    [{ kind: 'not_found' }, 'ไม่พบคนนี้ในทีม'],
    [{ kind: 'conflict', reason: 'last_manager' }, 'ต้องมีผู้ดูแลอย่างน้อย 1 คน'],
  ])('explains a refused team change (%#)', (failure, title) => {
    expect(teamFailureText(failure).title).toBe(title);
  });
});
