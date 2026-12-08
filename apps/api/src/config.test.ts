import { loadConfig } from '@je-solar/config';
import { describe, expect, it } from 'vitest';
import { apiConfigSchema } from './config.js';

const key = (byte: number) => Buffer.alloc(32, byte).toString('base64');
const BASE = {
  NODE_ENV: 'production',
  DATABASE_URL: 'postgres://je_app_login:pw@je-solar-db:5432/je_solar',
  LINE_LOGIN_CHANNEL_ID: '2001234567',
  SEAL_KEYS: `k2:${key(2)},k1:${key(1)}`,
  HMAC_KEY: key(3),
};

describe('apiConfigSchema', () => {
  it('reads a production environment with safe defaults', () => {
    const config = loadConfig(apiConfigSchema, BASE);
    if (!config.ok) throw config.error;
    const c = config.value;
    expect(c.PORT).toBe(8080);
    expect(c.CORS_ORIGINS.map((o) => o.origin)).toEqual(['https://survey.je.co.th']);
    const both = loadConfig(apiConfigSchema, {
      ...BASE,
      CORS_ORIGINS: 'https://survey.je.co.th, https://jesurvey.how.co.th',
    });
    expect(both.ok && both.value.CORS_ORIGINS.map((o) => o.host)).toEqual([
      'survey.je.co.th',
      'jesurvey.how.co.th',
    ]);
    expect(c.LINE_VERIFY_URL.href).toBe('https://api.line.me/oauth2/v2.1/verify');
    expect(c.TRUST_PROXY_HOPS).toBe(1);
    expect(c.DAILY_INTAKE_LIMIT).toBe(5);
    expect(c.REFERENCE_PREFIX).toBe('JE');
    const keys = c.SEAL_KEYS.reveal();
    expect(keys.activeKeyId).toBe('k2');
    expect([...keys.keys.keys()]).toEqual(['k2', 'k1']);
    expect(c.HMAC_KEY.reveal()).toHaveLength(32);
    // Secrets stay redacted when the config is logged.
    expect(JSON.stringify(c)).not.toContain(key(2));
  });

  it.each([
    [
      'a seal key that is not 32 bytes',
      { SEAL_KEYS: `k1:${Buffer.alloc(16).toString('base64')}` },
      'SEAL_KEYS',
    ],
    ['a seal key without an id', { SEAL_KEYS: key(1) }, 'SEAL_KEYS'],
    ['a key id with odd characters', { SEAL_KEYS: `k 1:${key(1)}` }, 'SEAL_KEYS'],
    ['a duplicated key id', { SEAL_KEYS: `k1:${key(1)},k1:${key(2)}` }, 'SEAL_KEYS'],
    ['an extra colon', { SEAL_KEYS: `k1:${key(1)}:x` }, 'SEAL_KEYS'],
    ['an empty key list', { SEAL_KEYS: '' }, 'SEAL_KEYS'],
    ['a short HMAC key', { HMAC_KEY: 'c2hvcnQ=' }, 'HMAC_KEY'],
    ['a non-base64 HMAC key', { HMAC_KEY: '***' }, 'HMAC_KEY'],
    ['a non-numeric channel', { LINE_LOGIN_CHANNEL_ID: 'abc' }, 'LINE_LOGIN_CHANNEL_ID'],
    ['an http verify URL', { LINE_VERIFY_URL: 'http://api.line.me/verify' }, 'LINE_VERIFY_URL'],
    [
      'an http CORS origin in production',
      { CORS_ORIGINS: 'https://a.example,http://survey.je.co.th' },
      'CORS_ORIGINS',
    ],
    ['a CORS origin with a path', { CORS_ORIGINS: 'https://survey.je.co.th/app' }, 'CORS_ORIGINS'],
    ['a CORS entry that is not a URL', { CORS_ORIGINS: 'survey' }, 'CORS_ORIGINS'],
    ['an ftp CORS origin', { CORS_ORIGINS: 'ftp://survey.je.co.th' }, 'CORS_ORIGINS'],
    ['a lower-case prefix', { REFERENCE_PREFIX: 'je' }, 'REFERENCE_PREFIX'],
  ])('refuses %s, naming the variable but not the value', (_name, override, path) => {
    const config = loadConfig(apiConfigSchema, { ...BASE, ...override });
    expect(config.ok).toBe(false);
    if (config.ok) return;
    expect(config.error.message).toContain(path);
    expect(config.error.message).not.toContain(key(1));
  });

  it('allows an http CORS origin outside production (local LIFF preview)', () => {
    const config = loadConfig(apiConfigSchema, {
      ...BASE,
      NODE_ENV: 'development',
      CORS_ORIGINS: 'http://localhost:5173',
    });
    expect(config.ok).toBe(true);
  });
});
