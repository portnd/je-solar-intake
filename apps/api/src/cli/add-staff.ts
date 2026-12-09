import { parseArgs } from 'node:util';
import { AppError, err, ok, type Result } from '@je-solar/kernel';
import type { StaffService } from '../application/staff-service.js';

export interface AddStaffArgs {
  readonly code: string;
  readonly label: string;
  readonly role: string;
}

const USAGE =
  'Usage: add-staff --code <enrolment code> --label <name shown to staff> [--role manager|viewer]';

/** Reads `add-staff`'s arguments; the role defaults to manager (the first one is a manager). */
export function parseAddStaffArgs(argv: readonly string[]): Result<AddStaffArgs, AppError> {
  let values: { code?: string | undefined; label?: string | undefined; role?: string | undefined };
  try {
    ({ values } = parseArgs({
      args: [...argv],
      options: {
        code: { type: 'string' },
        label: { type: 'string' },
        role: { type: 'string', default: 'manager' },
      },
      strict: true,
      allowPositionals: false,
    }));
  } catch (cause) {
    return err(new AppError('VALIDATION_FAILED', USAGE, { cause }));
  }
  if (values.code === undefined || values.label === undefined) {
    return err(new AppError('VALIDATION_FAILED', USAGE));
  }
  return ok({ code: values.code, label: values.label, role: values.role ?? 'manager' });
}

/**
 * Adds a staff member from the server's command line (ADR 0003 §3): how the first manager gets
 * in, and how access is restored if every manager is lost. Audited as a system action.
 */
export async function runAddStaff(
  staff: StaffService,
  argv: readonly string[],
  print: (line: string) => void,
): Promise<number> {
  const args = parseAddStaffArgs(argv);
  if (!args.ok) {
    print(args.error.message);
    return 64;
  }
  const result = await staff.addStaff(null, args.value);
  if (!result.ok) {
    const reason = result.error.details?.['reason'] ?? result.error.details?.['field'];
    print(`Not added: ${result.error.code}${typeof reason === 'string' ? ` (${reason})` : ''}`);
    return result.error.code === 'CONFLICT' ? 65 : 64;
  }
  print(
    `Added ${args.value.label} as ${args.value.role}. Staff now: ${String(result.value.length)}.`,
  );
  return 0;
}
