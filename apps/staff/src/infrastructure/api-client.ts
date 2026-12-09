import type { EstimatorSettings } from '@je-solar/domain/contract';
import type * as z from 'zod/mini';
import type {
  IntakeDetail,
  IntakeListQuery,
  IntakePage,
  NewStaffMember,
  SettingsView,
  StaffMe,
  StaffMember,
  StaffMemberPatch,
  StatusChangeRequest,
} from '../domain/staff.ts';
import {
  intakeDetailSchema,
  intakePageSchema,
  meSchema,
  memberListSchema,
  memberSchema,
  problemSchema,
  savedSettingsSchema,
  settingsViewSchema,
} from './api-schemas.ts';

/** How a call can fail, in the terms the screens act on (docs/api.md). */
export type ApiFailure =
  | { readonly kind: 'unauthenticated' }
  /**
   * 403: `not_staff`, `needs_manager`, `not_manager`, `cannot_change_own_access`, or unknown
   * (`null`).
   */
  | { readonly kind: 'forbidden'; readonly reason: string | null }
  | { readonly kind: 'not_found' }
  /** 409: `already_staff`, `last_manager`, `settings_changed`, or unknown (`null`). */
  | { readonly kind: 'conflict'; readonly reason: string | null }
  | { readonly kind: 'validation'; readonly field: string | null }
  | { readonly kind: 'rate_limited'; readonly retryAfterSeconds: number | null }
  | { readonly kind: 'unavailable' }
  | { readonly kind: 'unexpected'; readonly status: number };

export type ApiResult<T> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: ApiFailure };

/** The staff API as the page sees it (a port: tests and the preview mode swap it). */
export interface StaffApi {
  me(): Promise<ApiResult<StaffMe>>;
  listIntakes(query: IntakeListQuery): Promise<ApiResult<IntakePage>>;
  getIntake(reference: string): Promise<ApiResult<IntakeDetail>>;
  changeStatus(reference: string, change: StatusChangeRequest): Promise<ApiResult<IntakeDetail>>;
  listMembers(): Promise<ApiResult<readonly StaffMember[]>>;
  addMember(member: NewStaffMember): Promise<ApiResult<readonly StaffMember[]>>;
  updateMember(id: string, patch: StaffMemberPatch): Promise<ApiResult<StaffMember>>;
  getSettings(): Promise<ApiResult<SettingsView>>;
  /**
   * Saves the figures as a new version. `basedOnVersion` is the version the page loaded (`null`
   * before the first save); a 409 `settings_changed` means someone saved in between.
   */
  saveSettings(
    basedOnVersion: number | null,
    estimator: EstimatorSettings,
  ): Promise<ApiResult<{ readonly version: number }>>;
}

export interface StaffApiDeps {
  /** API origin (the VITE_API_BASE_URL build arg), without a trailing slash. */
  readonly baseUrl: string;
  readonly fetch: typeof fetch;
  /** LINE's ID token from the LIFF SDK, or `null` when there is none. Never stored. */
  readonly idToken: () => string | null;
  readonly timeoutMs?: number;
}

const DEFAULT_TIMEOUT_MS = 15_000;

/** `Retry-After` in seconds; the HTTP-date form is not used by the API and reads as unknown. */
export function parseRetryAfter(header: string | null): number | null {
  if (header === null || !/^\d{1,7}$/u.test(header.trim())) return null;
  return Number(header.trim());
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return undefined;
  }
}

async function readProblem(response: Response) {
  return problemSchema.safeParse(await readJson(response)).data?.details;
}

async function failureFor(response: Response): Promise<ApiFailure> {
  switch (response.status) {
    case 400:
      return { kind: 'validation', field: (await readProblem(response))?.field ?? null };
    case 401:
      return { kind: 'unauthenticated' };
    case 403:
      return { kind: 'forbidden', reason: (await readProblem(response))?.reason ?? null };
    case 404:
      return { kind: 'not_found' };
    case 409:
      return { kind: 'conflict', reason: (await readProblem(response))?.reason ?? null };
    case 429:
      return {
        kind: 'rate_limited',
        retryAfterSeconds: parseRetryAfter(response.headers.get('Retry-After')),
      };
    case 502:
    case 503:
    case 504:
      return { kind: 'unavailable' };
    default:
      return { kind: 'unexpected', status: response.status };
  }
}

/** A path segment from data the API gave us; encoded anyway, so it can never change the route. */
const segment = (value: string): string => encodeURIComponent(value);

export function createStaffApi(deps: StaffApiDeps): StaffApi {
  const timeoutMs = deps.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  async function call<S extends z.ZodMiniType>(
    path: string,
    schema: S,
    body?: unknown,
  ): Promise<ApiResult<z.infer<S>>> {
    // Every staff route needs the token; without one there is nothing to ask.
    const token = deps.idToken();
    if (token === null || token === '') return { ok: false, error: { kind: 'unauthenticated' } };
    const headers: Record<string, string> = {
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    let response: Response;
    try {
      response = await deps.fetch(`${deps.baseUrl}${path}`, {
        method: body === undefined ? 'GET' : 'POST',
        headers,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        credentials: 'omit',
        mode: 'cors',
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      // Offline, DNS, CORS refusal or the timeout: all mean "try again".
      return { ok: false, error: { kind: 'unavailable' } };
    }
    if (!response.ok) return { ok: false, error: await failureFor(response) };
    const parsed = schema.safeParse(await readJson(response));
    return parsed.success
      ? { ok: true, value: parsed.data }
      : { ok: false, error: { kind: 'unexpected', status: response.status } };
  }

  return {
    me: () => call('/v1/staff/me', meSchema),
    listIntakes: (query) => {
      const params = new URLSearchParams();
      if (query.status !== undefined) params.set('status', query.status);
      if (query.before !== undefined) params.set('before', query.before);
      const search = params.toString();
      return call(`/v1/staff/intakes${search === '' ? '' : `?${search}`}`, intakePageSchema);
    },
    getIntake: (reference) => call(`/v1/staff/intakes/${segment(reference)}`, intakeDetailSchema),
    changeStatus: (reference, change) =>
      call(`/v1/staff/intakes/${segment(reference)}/status`, intakeDetailSchema, change),
    listMembers: async () => {
      const result = await call('/v1/staff/members', memberListSchema);
      return result.ok ? { ok: true, value: result.value.members } : result;
    },
    addMember: async (member) => {
      const result = await call('/v1/staff/members', memberListSchema, member);
      return result.ok ? { ok: true, value: result.value.members } : result;
    },
    updateMember: (id, patch) => call(`/v1/staff/members/${segment(id)}`, memberSchema, patch),
    getSettings: () => call('/v1/staff/settings', settingsViewSchema),
    saveSettings: (basedOnVersion, estimator) =>
      call('/v1/staff/settings', savedSettingsSchema, { basedOnVersion, estimator }),
  };
}
