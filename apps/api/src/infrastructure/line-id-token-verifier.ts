import { createHash } from 'node:crypto';
import { AppError, err, ok, type Clock, type Result } from '@je-solar/kernel';
import type { IdTokenVerifier, VerifiedCustomer } from '../application/ports.js';

export interface LineIdTokenVerifierOptions {
  readonly verifyUrl: URL;
  /** The LINE Login channel id: the token's required audience. */
  readonly channelId: string;
  readonly clock: Clock;
  /** Injected by tests; defaults to the global fetch. */
  readonly fetch?: typeof fetch;
  readonly timeoutMs?: number;
  /** Verified tokens are remembered (by hash) so one survey costs LINE one call, not three. */
  readonly cacheSize?: number;
  readonly cacheTtlMs?: number;
}

const ISSUER = 'https://access.line.me';
const LINE_USER_ID = /^U[0-9a-f]{32}$/u;
const MAX_TOKEN_CHARS = 4096;

interface Cached {
  readonly customer: VerifiedCustomer;
  readonly expiresAt: number;
}

const unauthenticated = (message: string): AppError => new AppError('UNAUTHENTICATED', message);

/**
 * Verifies LIFF ID tokens with LINE's verify endpoint (ADR 0001 §3): LINE checks the signature,
 * and this adapter checks the issuer, the audience (our channel), the expiry and the subject's
 * shape. A token LINE rejects is 401; LINE being unreachable is 503, never a pass.
 */
export class LineIdTokenVerifier implements IdTokenVerifier {
  readonly #options: LineIdTokenVerifierOptions;
  readonly #fetch: typeof fetch;
  readonly #cache = new Map<string, Cached>();

  constructor(options: LineIdTokenVerifierOptions) {
    this.#options = options;
    this.#fetch = options.fetch ?? fetch;
  }

  async verify(idToken: string): Promise<Result<VerifiedCustomer, AppError>> {
    if (idToken.length === 0 || idToken.length > MAX_TOKEN_CHARS) {
      return err(unauthenticated('ID token missing or too long'));
    }
    const now = this.#options.clock.now().getTime();
    const key = createHash('sha256').update(idToken).digest('base64url');
    const cached = this.#cache.get(key);
    if (cached !== undefined) {
      if (cached.expiresAt > now) return ok(cached.customer);
      this.#cache.delete(key);
    }

    let response: Response;
    try {
      response = await this.#fetch(this.#options.verifyUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ id_token: idToken, client_id: this.#options.channelId }),
        signal: AbortSignal.timeout(this.#options.timeoutMs ?? 5_000),
      });
    } catch (cause) {
      return err(new AppError('DEPENDENCY_UNAVAILABLE', 'LINE verify unreachable', { cause }));
    }
    if (response.status === 400 || response.status === 401) {
      return err(unauthenticated('LINE rejected the ID token'));
    }
    if (!response.ok) {
      return err(
        new AppError('DEPENDENCY_UNAVAILABLE', `LINE verify answered ${String(response.status)}`),
      );
    }

    let body: unknown;
    try {
      body = await response.json();
    } catch (cause) {
      return err(
        new AppError('DEPENDENCY_UNAVAILABLE', 'LINE verify sent invalid JSON', { cause }),
      );
    }
    const claims = readClaims(body);
    if (claims === null) return err(unauthenticated('ID token claims are malformed'));
    if (claims.iss !== ISSUER) return err(unauthenticated('ID token issuer is not LINE'));
    if (claims.aud !== this.#options.channelId) {
      return err(unauthenticated('ID token is for another channel'));
    }
    const expiresAt = claims.exp * 1000;
    if (expiresAt <= now) return err(unauthenticated('ID token expired'));

    const customer = { lineUserId: claims.sub };
    this.#remember(key, {
      customer,
      expiresAt: Math.min(expiresAt, now + (this.#options.cacheTtlMs ?? 10 * 60_000)),
    });
    return ok(customer);
  }

  #remember(key: string, entry: Cached): void {
    const limit = this.#options.cacheSize ?? 1_000;
    if (this.#cache.size >= limit) {
      // Map keeps insertion order: drop the oldest entry.
      const oldest = this.#cache.keys().next();
      if (oldest.done !== true) this.#cache.delete(oldest.value);
    }
    this.#cache.set(key, entry);
  }
}

interface Claims {
  readonly iss: string;
  readonly sub: string;
  readonly aud: string;
  readonly exp: number;
}

function readClaims(body: unknown): Claims | null {
  if (typeof body !== 'object' || body === null) return null;
  const { iss, sub, aud, exp } = body as Record<string, unknown>;
  if (typeof iss !== 'string' || typeof aud !== 'string') return null;
  if (typeof sub !== 'string' || !LINE_USER_ID.test(sub)) return null;
  if (typeof exp !== 'number' || !Number.isSafeInteger(exp)) return null;
  return { iss, sub, aud, exp };
}
