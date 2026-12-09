import { describe, expect, it } from 'vitest';
import { parseAddStaffArgs } from './add-staff.js';

describe('parseAddStaffArgs', () => {
  it('reads the code and label and defaults the role to manager', () => {
    expect(parseAddStaffArgs(['--code', 'c', '--label', 'เจ้าของ'])).toEqual({
      ok: true,
      value: { code: 'c', label: 'เจ้าของ', role: 'manager' },
    });
    expect(parseAddStaffArgs(['--code', 'c', '--label', 'l', '--role', 'viewer'])).toMatchObject({
      ok: true,
      value: { role: 'viewer' },
    });
  });

  it('prints the usage for missing or unknown arguments', () => {
    for (const argv of [
      [],
      ['--code', 'c'],
      ['--code', 'c', '--label', 'l', '--admin'],
      ['extra'],
    ]) {
      const result = parseAddStaffArgs(argv);
      expect(result.ok ? null : result.error.message).toMatch(/^Usage: add-staff/u);
    }
  });
});
