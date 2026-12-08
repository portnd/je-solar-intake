import type * as z from 'zod/mini';
import type {
  EstimateRequest,
  EstimateResult,
  IntakeBody,
  IntakeCreated,
  SurveyConfig,
} from '../domain/survey.ts';
import {
  configSchema,
  estimateResponseSchema,
  intakeCreatedSchema,
  problemSchema,
} from './api-schemas.ts';

/** How a call can fail, in the terms the screens act on (docs/api.md error table). */
export type ApiFailure =
  | { readonly kind: 'unauthenticated' }
  | { readonly kind: 'rate_limited'; readonly retryAfterSeconds: number | null }
  | { readonly kind: 'validation'; readonly field: string | null }
  | { readonly kind: 'unavailable' }
  | { readonly kind: 'unexpected'; readonly status: number };

export type ApiResult<T> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: ApiFailure };

/** The survey API as the app sees it (a port: tests and the preview mode swap it). */
export interface SurveyApi {
  getConfig(): Promise<ApiResult<SurveyConfig>>;
  estimate(request: EstimateRequest): Promise<ApiResult<EstimateResult>>;
  submitIntake(body: IntakeBody): Promise<ApiResult<IntakeCreated>>;
}

export interface SurveyApiDeps {
  /** API origin (the VITE_API_BASE_URL build arg), without a trailing slash. */
  readonly baseUrl: string;
  readonly fetch: typeof fetch;
  /** LINE's ID token from the LIFF SDK, or `null` when there is none. */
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

async function failureFor(response: Response): Promise<ApiFailure> {
  switch (response.status) {
    case 401:
      return { kind: 'unauthenticated' };
    case 429:
      return {
        kind: 'rate_limited',
        retryAfterSeconds: parseRetryAfter(response.headers.get('Retry-After')),
      };
    case 400: {
      const problem = problemSchema.safeParse(await readJson(response));
      return { kind: 'validation', field: problem.data?.details?.field ?? null };
    }
    case 502:
    case 503:
    case 504:
      return { kind: 'unavailable' };
    default:
      return { kind: 'unexpected', status: response.status };
  }
}

export function createSurveyApi(deps: SurveyApiDeps): SurveyApi {
  const timeoutMs = deps.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  async function call<S extends z.ZodMiniType>(
    path: string,
    schema: S,
    options: { readonly body?: unknown; readonly authenticated: boolean },
  ): Promise<ApiResult<z.infer<S>>> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (options.authenticated) {
      const token = deps.idToken();
      if (token === null || token === '') return { ok: false, error: { kind: 'unauthenticated' } };
      headers['Authorization'] = `Bearer ${token}`;
    }
    if (options.body !== undefined) headers['Content-Type'] = 'application/json';
    let response: Response;
    try {
      response = await deps.fetch(`${deps.baseUrl}${path}`, {
        method: options.body === undefined ? 'GET' : 'POST',
        headers,
        ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
        credentials: 'omit',
        mode: 'cors',
        cache: 'no-store',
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
    getConfig: () => call('/v1/survey/config', configSchema, { authenticated: false }),
    estimate: async (request) => {
      const result = await call('/v1/survey/estimate', estimateResponseSchema, {
        body: request,
        authenticated: true,
      });
      return result.ok ? { ok: true, value: result.value.estimate } : result;
    },
    submitIntake: (body) =>
      call('/v1/survey/intakes', intakeCreatedSchema, { body, authenticated: true }),
  };
}
