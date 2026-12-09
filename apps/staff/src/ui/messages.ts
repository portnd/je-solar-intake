import type { ApiFailure } from '../infrastructure/api-client.ts';

/** Thai wording for failed calls, shared by every page. Short and plain, as staff read it. */

export function formatWait(seconds: number): string {
  if (seconds < 60) return `${String(Math.max(1, Math.ceil(seconds)))} วินาที`;
  if (seconds < 3600) return `${String(Math.ceil(seconds / 60))} นาที`;
  return `ประมาณ ${String(Math.ceil(seconds / 3600))} ชั่วโมง`;
}

export interface FailureText {
  readonly title: string;
  readonly message: string;
}

/** Why the API refused (403 `details.reason`), for the reasons the pages know. */
const FORBIDDEN = new Map<string, FailureText>([
  ['not_staff', { title: 'บัญชีนี้ไม่มีสิทธิ์แล้ว', message: 'โหลดหน้าใหม่เพื่อดูรหัสสำหรับส่งให้ผู้ดูแล' }],
  ['needs_manager', { title: 'ต้องเป็นผู้ดูแล', message: 'สิทธิ์ของคุณดูได้อย่างเดียว' }],
  ['not_manager', { title: 'ต้องเป็นผู้ดูแล', message: 'สิทธิ์ของคุณเปลี่ยนไปแล้ว ลองโหลดหน้าใหม่' }],
  ['cannot_change_own_access', { title: 'เปลี่ยนสิทธิ์ของตัวเองไม่ได้', message: 'ให้ผู้ดูแลคนอื่นเปลี่ยนให้' }],
]);

/** Why the API refused (409 `details.reason`), for the reasons the pages know. */
const CONFLICT = new Map<string, FailureText>([
  ['already_staff', { title: 'คนนี้อยู่ในทีมแล้ว', message: 'ดูชื่อเขาได้ในรายชื่อด้านล่าง' }],
  ['last_manager', { title: 'ต้องมีผู้ดูแลอย่างน้อย 1 คน', message: 'เพิ่มผู้ดูแลคนอื่นก่อน แล้วค่อยเปลี่ยนคนนี้' }],
  [
    'settings_changed',
    { title: 'มีคนบันทึกราคาใหม่ระหว่างนี้', message: 'โหลดราคาล่าสุดแล้วแก้อีกครั้ง ที่แก้ไว้จะหายไป' },
  ],
]);

const known = (table: ReadonlyMap<string, FailureText>, reason: string | null) =>
  reason === null ? undefined : table.get(reason);

export function failureText(failure: ApiFailure): FailureText {
  switch (failure.kind) {
    case 'unavailable':
      return { title: 'เชื่อมต่อไม่ได้', message: 'เช็กอินเทอร์เน็ตแล้วลองใหม่' };
    case 'rate_limited':
      return {
        title: 'ขอถี่เกินไป',
        message:
          failure.retryAfterSeconds === null
            ? 'รอสักครู่แล้วลองใหม่'
            : `รอ ${formatWait(failure.retryAfterSeconds)} แล้วลองใหม่`,
      };
    case 'unauthenticated':
      return { title: 'กำลังเข้าสู่ระบบใหม่', message: 'การเข้าสู่ระบบหมดอายุแล้ว' };
    case 'forbidden':
      return (
        known(FORBIDDEN, failure.reason) ?? {
          title: 'ไม่มีสิทธิ์ทำรายการนี้',
          message: 'ติดต่อผู้ดูแล',
        }
      );
    case 'not_found':
      return { title: 'ไม่พบข้อมูล', message: 'อาจถูกลบหรือรหัสไม่ถูกต้อง' };
    case 'conflict':
      return (
        known(CONFLICT, failure.reason) ?? {
          title: 'ทำรายการนี้ไม่ได้',
          message: 'โหลดหน้าใหม่แล้วลองอีกครั้ง',
        }
      );
    case 'validation':
      return { title: 'ข้อมูลไม่ถูกต้อง', message: 'ตรวจอีกครั้งแล้วลองใหม่' };
    case 'unexpected':
      return { title: 'เกิดข้อผิดพลาด', message: 'ลองใหม่อีกครั้ง' };
  }
}

const STATUS_FIELDS = new Map<string, FailureText>([
  ['quoteSatang', { title: 'ราคาที่เสนอไม่ถูกต้อง', message: 'ตรวจตัวเลขแล้วลองใหม่' }],
  ['note', { title: 'บันทึกยาวเกินไป', message: 'ไม่เกิน 2,000 ตัวอักษร' }],
  [
    'status',
    {
      title: 'เปลี่ยนเป็นสถานะนี้ไม่ได้',
      message: 'อาจมีคนเปลี่ยนไปก่อนแล้ว โหลดหน้าใหม่แล้วลองอีกครั้ง',
    },
  ],
]);

const TEAM_FIELDS = new Map<string, FailureText>([
  ['code', { title: 'รหัสไม่ถูกต้อง', message: 'ลองคัดลอกรหัสมาใหม่อีกครั้ง' }],
  ['label', { title: 'ชื่อไม่ถูกต้อง', message: 'ใส่ชื่อ 1–60 ตัวอักษร' }],
]);

/** A failed status change, in the form's terms. */
export function statusFailureText(failure: ApiFailure): FailureText {
  const field = failure.kind === 'validation' ? known(STATUS_FIELDS, failure.field) : undefined;
  if (field !== undefined) return field;
  if (failure.kind === 'not_found') {
    return { title: 'ไม่พบงานนี้แล้ว', message: 'กลับไปที่รายการแล้วลองใหม่' };
  }
  return failureText(failure);
}

/** A failed change to the team list, in the team page's terms. */
export function teamFailureText(failure: ApiFailure): FailureText {
  const field = failure.kind === 'validation' ? known(TEAM_FIELDS, failure.field) : undefined;
  if (field !== undefined) return field;
  if (failure.kind === 'not_found') {
    return { title: 'ไม่พบคนนี้ในทีม', message: 'โหลดหน้าใหม่แล้วลองอีกครั้ง' };
  }
  return failureText(failure);
}
