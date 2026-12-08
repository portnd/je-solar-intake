import {
  logLevel,
  nodeEnvironment,
  port,
  positiveInteger,
  Secret,
  secretUrl,
  url,
} from '@je-solar/config';
import { z } from 'zod';

const KEY_ID = /^[A-Za-z0-9_-]{1,64}$/u;
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/u;

function decodeKey(base64: string): Buffer | null {
  if (!BASE64.test(base64)) return null;
  const key = Buffer.from(base64, 'base64');
  return key.length === 32 ? key : null;
}

/**
 * `id:base64` pairs, comma-separated (ADR 0001 §3). Each key is 32 random bytes (AES-256). The
 * first pair is the active key; the others only open older rows during a rotation.
 */
const sealKeys = z
  .string()
  .min(1, 'must not be empty')
  .transform((value, context) => {
    const keys = new Map<string, Buffer>();
    let active: string | undefined;
    for (const pair of value.split(',')) {
      const [id, base64, ...rest] = pair.trim().split(':');
      const key = base64 === undefined ? null : decodeKey(base64);
      if (id === undefined || !KEY_ID.test(id) || key === null || rest.length > 0) {
        context.addIssue({ code: 'custom', message: 'each key must be id:base64 of 32 bytes' });
        return z.NEVER;
      }
      if (keys.has(id)) {
        context.addIssue({ code: 'custom', message: `key id ${id} appears twice` });
        return z.NEVER;
      }
      keys.set(id, key);
      active ??= id;
    }
    if (active === undefined) {
      context.addIssue({ code: 'custom', message: 'at least one key is required' });
      return z.NEVER;
    }
    return new Secret({ activeKeyId: active, keys });
  });

/** 32 random bytes, base64: keys the HMAC of the LINE user id (rate limits, previous surveys). */
const hmacKey = z.string().transform((value, context) => {
  const key = decodeKey(value);
  if (key === null) {
    context.addIssue({ code: 'custom', message: 'must be base64 of 32 bytes' });
    return z.NEVER;
  }
  return new Secret(key);
});

export const apiConfigSchema = z
  .object({
    NODE_ENV: nodeEnvironment,
    LOG_LEVEL: logLevel.default('info'),
    HOST: z.string().min(1).default('0.0.0.0'),
    PORT: port.default(8080),
    /** The application role (`je_app` member), never the migrator. */
    DATABASE_URL: secretUrl(['postgres:', 'postgresql:']),
    DATABASE_MAX_CONNECTIONS: positiveInteger.default(10),
    /** The LINE Login channel the LIFF app belongs to: the ID token's `aud`. */
    LINE_LOGIN_CHANNEL_ID: z.string().regex(/^\d{6,20}$/u, 'must be the numeric channel id'),
    LINE_VERIFY_URL: url(['https:']).default(new URL('https://api.line.me/oauth2/v2.1/verify')),
    /** The LIFF page's origins, comma-separated (the final host and, while DNS moves, an interim one). */
    CORS_ORIGINS: z
      .string()
      .default('https://survey.je.co.th')
      .transform((value, context) => {
        const origins: URL[] = [];
        for (const item of value.split(',')) {
          const parsed = URL.canParse(item.trim()) ? new URL(item.trim()) : null;
          if (
            parsed === null ||
            !['https:', 'http:'].includes(parsed.protocol) ||
            parsed.origin !== item.trim()
          ) {
            context.addIssue({ code: 'custom', message: 'each entry must be a bare origin' });
            return z.NEVER;
          }
          origins.push(parsed);
        }
        return origins;
      }),
    SEAL_KEYS: sealKeys,
    HMAC_KEY: hmacKey,
    REFERENCE_PREFIX: z
      .string()
      .regex(/^[A-Z]{2,4}$/u)
      .default('JE'),
    BUSINESS_NAME: z.string().min(1).max(60).default('JE Solar'),
    BUSINESS_PHONE: z
      .string()
      .regex(/^0\d{8,9}$/u)
      .default('0935982979'),
    /** Reverse proxies in front of the API (Caddy = 1); decides which X-Forwarded-For hop is real. */
    TRUST_PROXY_HOPS: z.string().regex(/^\d$/u).transform(Number).default(1),
    RATE_LIMIT_PER_MINUTE: positiveInteger.default(60),
    DAILY_INTAKE_LIMIT: positiveInteger.default(5),
  })
  .refine(
    (config) =>
      config.NODE_ENV !== 'production' ||
      config.CORS_ORIGINS.every((origin) => origin.protocol === 'https:'),
    {
      path: ['CORS_ORIGINS'],
      error: 'must be https in production',
    },
  );

export type ApiConfig = z.output<typeof apiConfigSchema>;
