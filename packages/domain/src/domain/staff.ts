import { err, ok, type AppError, type Result } from '@je-solar/kernel';
import { charLength, cleanText, invalid, oneOf } from './validation.js';

/**
 * Who may use the staff pages (ADR 0001 §9, ADR 0003). `viewer` reads surveys; `manager` also
 * changes their status and manages staff.
 */
export const STAFF_ROLES = ['viewer', 'manager'] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

export const MAX_STAFF_LABEL_CHARS = 60;

/** Whether `role` may do what `needed` allows. */
export function hasRole(role: StaffRole, needed: StaffRole): boolean {
  return needed === 'viewer' || role === 'manager';
}

export function parseStaffRole(value: string): Result<StaffRole, AppError> {
  return oneOf('staff', 'role', value, STAFF_ROLES);
}

/** How the pages name a staff member ("ช่างเอ"): cleaned, one line, 1 to 60 characters. */
export function parseStaffLabel(value: string): Result<string, AppError> {
  const label = cleanText(value).replace(/\s+/gu, ' ');
  if (label === '') return err(invalid('staff', 'label', 'is required'));
  if (charLength(label) > MAX_STAFF_LABEL_CHARS) {
    return err(invalid('staff', 'label', `at most ${String(MAX_STAFF_LABEL_CHARS)} characters`));
  }
  return ok(label);
}

/** The HMAC-SHA256 of a LINE user id is 32 bytes; its code is 43 base64url characters. */
const HMAC_BYTES = 32;
const ENROLMENT_CODE = /^[A-Za-z0-9_-]{43}$/u;

/**
 * The enrolment code a person who is not staff yet sends to a manager (ADR 0003 §3): their own
 * LINE user HMAC in base64url. It is not the LINE id and grants nothing by itself.
 */
export function enrolmentCodeFor(lineUserHmac: Uint8Array): string {
  if (lineUserHmac.length !== HMAC_BYTES) throw new Error('A LINE user HMAC is 32 bytes');
  return Buffer.from(lineUserHmac).toString('base64url');
}

/** The HMAC an enrolment code stands for; spaces a chat app adds around it are ignored. */
export function parseEnrolmentCode(value: string): Result<Buffer, AppError> {
  const code = value.trim();
  if (!ENROLMENT_CODE.test(code)) {
    return err(invalid('staff', 'code', 'is not an enrolment code'));
  }
  const bytes = Buffer.from(code, 'base64url');
  // 43 characters can carry stray low bits; only the canonical spelling is accepted.
  if (bytes.length !== HMAC_BYTES || bytes.toString('base64url') !== code) {
    return err(invalid('staff', 'code', 'is not an enrolment code'));
  }
  return ok(bytes);
}
