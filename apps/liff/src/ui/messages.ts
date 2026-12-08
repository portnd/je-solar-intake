import type { ApiFailure } from '../infrastructure/api-client.ts';

/** Thai wording for waits and failed calls, shared by every screen that calls the API. */

export function formatWait(seconds: number): string {
  if (seconds < 60) return `${String(Math.max(1, Math.ceil(seconds)))} วินาที`;
  if (seconds < 3600) return `${String(Math.ceil(seconds / 60))} นาที`;
  return `ประมาณ ${String(Math.ceil(seconds / 3600))} ชั่วโมง`;
}

export interface FailureText {
  readonly title: string;
  readonly message: string;
}

export function failureText(failure: ApiFailure): FailureText {
  switch (failure.kind) {
    case 'unavailable':
      return {
        title: 'เชื่อมต่อระบบไม่สำเร็จ',
        message: 'ระบบไม่ตอบสนองชั่วคราว กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองอีกครั้ง',
      };
    case 'rate_limited':
      return {
        title: 'มีการส่งคำขอบ่อยเกินไป',
        message:
          failure.retryAfterSeconds === null
            ? 'กรุณารอสักครู่แล้วลองอีกครั้ง'
            : `กรุณารอ ${formatWait(failure.retryAfterSeconds)} แล้วลองอีกครั้ง`,
      };
    case 'unauthenticated':
      return {
        title: 'กำลังเข้าสู่ระบบ LINE อีกครั้ง',
        message: 'การเข้าสู่ระบบหมดอายุ ระบบจะพาไปเข้าสู่ระบบใหม่',
      };
    case 'validation':
      return {
        title: 'ข้อมูลบางส่วนไม่ถูกต้อง',
        message: 'กรุณาตรวจสอบข้อมูลแล้วลองอีกครั้ง',
      };
    case 'unexpected':
      return {
        title: 'เกิดข้อผิดพลาดที่ไม่คาดคิด',
        message: 'กรุณาลองอีกครั้ง หากยังไม่สำเร็จ โทรหาเราได้เลย',
      };
  }
}
