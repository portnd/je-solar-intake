import { describe, expect, it, vi } from 'vitest';
import { LineIdTokenVerifier } from './line-id-token-verifier.js';

const CHANNEL = '2001234567';
const SUB = `U${'0123456789abcdef'.repeat(2)}`;
const NOW = new Date('2026-12-09T03:00:00Z');
const nowSeconds = NOW.getTime() / 1000;
const clock = { now: () => NOW };

const claims = (overrides: Record<string, unknown> = {}) => ({
  iss: 'https://access.line.me',
  sub: SUB,
  aud: CHANNEL,
  exp: nowSeconds + 3600,
  iat: nowSeconds - 60,
  ...overrides,
});

function verifierWith(respond: () => Promise<Response>, options: { cacheSize?: number } = {}) {
  const fetch = vi.fn<typeof globalThis.fetch>(respond);
  const verifier = new LineIdTokenVerifier({
    verifyUrl: new URL('https://api.line.me/oauth2/v2.1/verify'),
    channelId: CHANNEL,
    clock,
    fetch,
    ...options,
  });
  return { verifier, fetch };
}

const json =
  (body: unknown, status = 200) =>
  () =>
    Promise.resolve(new Response(JSON.stringify(body), { status }));

describe('LineIdTokenVerifier', () => {
  it('asks LINE with the token and our channel, and returns the user id', async () => {
    const { verifier, fetch } = verifierWith(json(claims()));
    expect(await verifier.verify('a.b.c')).toEqual({ ok: true, value: { lineUserId: SUB } });
    const [url, init] = fetch.mock.calls[0] ?? [];
    expect(url).toEqual(new URL('https://api.line.me/oauth2/v2.1/verify'));
    expect(init?.method).toBe('POST');
    expect(init?.body).toBeInstanceOf(URLSearchParams);
    const body = init?.body as URLSearchParams;
    expect(body.get('id_token')).toBe('a.b.c');
    expect(body.get('client_id')).toBe(CHANNEL);
  });

  it('remembers a verified token until it expires', async () => {
    const { verifier, fetch } = verifierWith(json(claims({ exp: nowSeconds + 30 })));
    await verifier.verify('a.b.c');
    await verifier.verify('a.b.c');
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('asks again once the remembered token has expired', async () => {
    let now = NOW;
    const fetch = vi.fn<typeof globalThis.fetch>(json(claims({ exp: nowSeconds + 30 })));
    const verifier = new LineIdTokenVerifier({
      verifyUrl: new URL('https://api.line.me/oauth2/v2.1/verify'),
      channelId: CHANNEL,
      clock: { now: () => now },
      fetch,
    });
    await verifier.verify('a.b.c');
    now = new Date(NOW.getTime() + 31_000);
    const second = await verifier.verify('a.b.c');
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(!second.ok && second.error.code).toBe('UNAUTHENTICATED');
  });

  it('keeps the cache bounded', async () => {
    const { verifier, fetch } = verifierWith(json(claims()), { cacheSize: 2 });
    await verifier.verify('t.1.x');
    await verifier.verify('t.2.x');
    await verifier.verify('t.3.x');
    await verifier.verify('t.1.x');
    expect(fetch).toHaveBeenCalledTimes(4);
  });

  it.each([
    ['an empty token', ''],
    ['an oversized token', 'x'.repeat(4097)],
  ])('refuses %s without calling LINE', async (_name, token) => {
    const { verifier, fetch } = verifierWith(json(claims()));
    const result = await verifier.verify(token);
    expect(!result.ok && result.error.code).toBe('UNAUTHENTICATED');
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([
    ['LINE rejects it', json({ error: 'invalid_request' }, 400)],
    ['another issuer', json(claims({ iss: 'https://evil.example' }))],
    ['another channel', json(claims({ aud: '1999999999' }))],
    ['an expired token', json(claims({ exp: nowSeconds - 1 }))],
    ['a malformed subject', json(claims({ sub: 'not-a-line-id' }))],
    ['a missing expiry', json(claims({ exp: 'soon' }))],
    ['a missing audience', json(claims({ aud: 42 }))],
    ['a non-object body', json('nope')],
  ])('is 401 for %s', async (_name, respond) => {
    const { verifier } = verifierWith(respond);
    const result = await verifier.verify('a.b.c');
    expect(!result.ok && result.error.code).toBe('UNAUTHENTICATED');
  });

  it.each([
    ['LINE is down', json({}, 502)],
    ['the network fails', () => Promise.reject(new TypeError('fetch failed'))],
    ['LINE sends broken JSON', () => Promise.resolve(new Response('<html>', { status: 200 }))],
  ])('is 503, never a pass, when %s', async (_name, respond) => {
    const { verifier } = verifierWith(respond);
    const result = await verifier.verify('a.b.c');
    expect(!result.ok && result.error.code).toBe('DEPENDENCY_UNAVAILABLE');
  });
});
