import { ERROR_CATALOG, isAppError, type ErrorCode } from '@je-solar/kernel';
import {
  hasZodFastifySchemaValidationErrors,
  isResponseSerializationError,
} from 'fastify-type-provider-zod';
import { z } from 'zod';

/** RFC 9457 problem details: the only error shape the API returns (docs/api.md). */
export const problemSchema = z.object({
  type: z.string(),
  title: z.string(),
  status: z.number().int(),
  code: z.string(),
  requestId: z.string(),
  /** Where a 400 points (`location.lat`) and why, so the LIFF app can show it on the right step. */
  details: z.object({ field: z.string().optional(), reason: z.string().optional() }).optional(),
});

export type Problem = z.infer<typeof problemSchema>;

export interface MappedError {
  readonly problem: Problem;
  /** Server-side failures are logged with full detail; client errors are not. */
  readonly logAsError: boolean;
  /** Seconds for a `Retry-After` header on 429. */
  readonly retryAfterSeconds?: number;
}

const FIELD = /^[A-Za-z][A-Za-z0-9_.]{0,63}$/u;
const MAX_REASON_CHARS = 160;

function problemFor(code: ErrorCode, requestId: string, status?: number): Problem {
  return {
    type: 'about:blank',
    title: ERROR_CATALOG[code].title,
    status: status ?? ERROR_CATALOG[code].httpStatus,
    code,
    requestId,
  };
}

function codeForStatus(status: number): ErrorCode {
  switch (status) {
    case 401:
      return 'UNAUTHENTICATED';
    case 403:
      return 'FORBIDDEN';
    case 404:
      return 'NOT_FOUND';
    case 409:
      return 'CONFLICT';
    case 429:
      return 'RATE_LIMITED';
    default:
      return 'VALIDATION_FAILED';
  }
}

/** A JSON pointer from the schema validator (`/location/lat`) as a dotted field name. */
function fieldFromPointer(pointer: string): string | undefined {
  const field = pointer.split('/').filter(Boolean).join('.');
  return FIELD.test(field) ? field : undefined;
}

function shortReason(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length === 0) return undefined;
  return value.length > MAX_REASON_CHARS ? value.slice(0, MAX_REASON_CHARS) : value;
}

function details(field: string | undefined, reason: string | undefined): Pick<Problem, 'details'> {
  if (field === undefined && reason === undefined) return {};
  return {
    details: { ...(field !== undefined && { field }), ...(reason !== undefined && { reason }) },
  };
}

/**
 * Maps any thrown value to a safe problem document. Internal messages, stack traces and causes
 * never reach the client; validation details carry only a field name and a fixed reason.
 */
export function mapError(error: unknown, requestId: string): MappedError {
  if (typeof error !== 'object' || error === null) {
    return { problem: problemFor('INTERNAL', requestId), logAsError: true };
  }
  if (hasZodFastifySchemaValidationErrors(error)) {
    const first = error.validation[0];
    return {
      problem: {
        ...problemFor('VALIDATION_FAILED', requestId),
        ...details(
          first === undefined ? undefined : fieldFromPointer(first.instancePath),
          shortReason(first?.message),
        ),
      },
      logAsError: false,
    };
  }
  if (isResponseSerializationError(error)) {
    return { problem: problemFor('INTERNAL', requestId), logAsError: true };
  }
  if (isAppError(error)) {
    if (error.httpStatus >= 500) {
      return { problem: problemFor(error.code, requestId), logAsError: true };
    }
    // FIELD is anchored with one bounded character class: linear time.
    // nosemgrep: ajinabraham.njsscan.dos.regex_dos.regex_dos
    const rawField = error.details?.['field'];
    const field = typeof rawField === 'string' && FIELD.test(rawField) ? rawField : undefined;
    const reason =
      error.code === 'VALIDATION_FAILED'
        ? shortReason(error.details?.['reason'] ?? error.message.replace(/^[^:]*: /u, ''))
        : shortReason(error.details?.['reason']);
    const retry = error.details?.['retryAfterSeconds'];
    return {
      problem: { ...problemFor(error.code, requestId), ...details(field, reason) },
      logAsError: false,
      ...(typeof retry === 'number' && Number.isSafeInteger(retry) && retry > 0
        ? { retryAfterSeconds: retry }
        : {}),
    };
  }
  const status = (error as { statusCode?: unknown }).statusCode;
  if (typeof status === 'number' && status >= 400 && status < 500) {
    // Framework-level client errors: malformed JSON, body too large, unsupported media type…
    return { problem: problemFor(codeForStatus(status), requestId, status), logAsError: false };
  }
  return { problem: problemFor('INTERNAL', requestId), logAsError: true };
}
