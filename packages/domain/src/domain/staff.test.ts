import { describe, expect, it } from 'vitest';
import {
  MAX_STAFF_LABEL_CHARS,
  enrolmentCodeFor,
  hasRole,
  parseEnrolmentCode,
  parseStaffLabel,
  parseStaffRole,
} from './staff.js';

const HMAC = Buffer.from(Array.from({ length: 32 }, (_, i) => i * 7));

describe('hasRole', () => {
  it('lets a manager do everything and a viewer only read', () => {
    expect(hasRole('manager', 'manager')).toBe(true);
    expect(hasRole('manager', 'viewer')).toBe(true);
    expect(hasRole('viewer', 'viewer')).toBe(true);
    expect(hasRole('viewer', 'manager')).toBe(false);
  });
});

describe('parseStaffRole', () => {
  it('accepts the two roles only', () => {
    expect(parseStaffRole('viewer')).toEqual({ ok: true, value: 'viewer' });
    expect(parseStaffRole('manager')).toEqual({ ok: true, value: 'manager' });
    expect(parseStaffRole('admin')).toMatchObject({
      ok: false,
      error: { details: { field: 'role' } },
    });
  });
});

describe('parseStaffLabel', () => {
  it('cleans the label to one line', () => {
    expect(parseStaffLabel('  ช่าง\tเอ \n ')).toEqual({ ok: true, value: 'ช่าง เอ' });
  });

  it('counts characters, not bytes, and refuses empty or long labels', () => {
    expect(parseStaffLabel('ก'.repeat(MAX_STAFF_LABEL_CHARS)).ok).toBe(true);
    for (const value of ['', '   ', 'ก'.repeat(MAX_STAFF_LABEL_CHARS + 1)]) {
      expect(parseStaffLabel(value)).toMatchObject({
        ok: false,
        error: { details: { field: 'label' } },
      });
    }
  });
});

describe('enrolment codes', () => {
  it('round-trips a LINE user HMAC as 43 base64url characters', () => {
    const code = enrolmentCodeFor(HMAC);
    expect(code).toMatch(/^[A-Za-z0-9_-]{43}$/u);
    expect(parseEnrolmentCode(`  ${code}\n`)).toEqual({ ok: true, value: HMAC });
  });

  it('refuses anything that is not a canonical 32-byte code', () => {
    const code = enrolmentCodeFor(HMAC);
    // 43 characters hold 258 bits for 256: the last character's two low bits must be zero.
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    const last = alphabet.indexOf(code.at(-1) ?? '');
    const strayBits = `${code.slice(0, 42)}${alphabet.charAt(last | 1)}`;
    expect(strayBits).not.toBe(code);
    for (const value of ['', code.slice(1), `${code}A`, `${code.slice(0, 42)}+`, strayBits]) {
      const result = parseEnrolmentCode(value);
      expect({ value, ok: result.ok }).toEqual({ value, ok: false });
    }
  });

  it('only encodes 32-byte HMACs', () => {
    expect(() => enrolmentCodeFor(Buffer.alloc(16))).toThrow(/32 bytes/u);
  });
});
