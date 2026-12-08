import { describe, expect, it } from 'vitest';
import { AesGcmSealer } from './aes-gcm-sealer.js';

const k1 = Buffer.alloc(32, 1);
const k2 = Buffer.alloc(32, 2);
const hmacKey = Buffer.alloc(32, 3);
const keys = (activeKeyId: string, entries: [string, Buffer][]) => ({
  activeKeyId,
  keys: new Map(entries) as ReadonlyMap<string, Buffer>,
});
const USER = `U${'a'.repeat(32)}`;

describe('AesGcmSealer', () => {
  const sealer = new AesGcmSealer(keys('k1', [['k1', k1]]), hmacKey);

  it('opens what it sealed, with the same context', () => {
    const sealed = sealer.seal(USER, 'intake:1');
    expect(sealed.keyId).toBe('k1');
    // 12-byte IV + 33-byte id + 16-byte tag: inside the column's 29–512 bytes.
    expect(sealed.ciphertext).toHaveLength(61);
    expect(sealed.ciphertext.includes(Buffer.from(USER))).toBe(false);
    expect(sealer.open(sealed, 'intake:1')).toEqual({ ok: true, value: USER });
  });

  it('uses a fresh IV each time', () => {
    expect(sealer.seal(USER, 'c').ciphertext.equals(sealer.seal(USER, 'c').ciphertext)).toBe(false);
  });

  it('refuses a ciphertext moved to another row (context is authenticated)', () => {
    const sealed = sealer.seal(USER, 'intake:1');
    const opened = sealer.open(sealed, 'intake:2');
    expect(opened.ok).toBe(false);
  });

  it('refuses a tampered or truncated ciphertext', () => {
    const sealed = sealer.seal(USER, 'c');
    const flipped = Buffer.from(sealed.ciphertext);
    flipped[20] = (flipped[20] ?? 0) ^ 1;
    expect(sealer.open({ ...sealed, ciphertext: flipped }, 'c').ok).toBe(false);
    expect(sealer.open({ ...sealed, ciphertext: sealed.ciphertext.subarray(0, 20) }, 'c').ok).toBe(
      false,
    );
  });

  it('opens rows sealed with an older key during a rotation', () => {
    const old = new AesGcmSealer(keys('k1', [['k1', k1]]), hmacKey).seal(USER, 'c');
    const rotated = new AesGcmSealer(
      keys('k2', [
        ['k2', k2],
        ['k1', k1],
      ]),
      hmacKey,
    );
    expect(rotated.seal(USER, 'c').keyId).toBe('k2');
    expect(rotated.open(old, 'c')).toEqual({ ok: true, value: USER });
  });

  it('reports a key it does not have', () => {
    const sealed = sealer.seal(USER, 'c');
    const opened = sealer.open({ ...sealed, keyId: 'gone' }, 'c');
    expect(!opened.ok && opened.error.code).toBe('CONFIG_INVALID');
  });

  it('gives a stable 32-byte keyed hash', () => {
    expect(sealer.hmac(USER)).toHaveLength(32);
    expect(sealer.hmac(USER).equals(sealer.hmac(USER))).toBe(true);
    expect(sealer.hmac(USER).equals(sealer.hmac(`U${'b'.repeat(32)}`))).toBe(false);
    const other = new AesGcmSealer(keys('k1', [['k1', k1]]), Buffer.alloc(32, 9));
    expect(other.hmac(USER).equals(sealer.hmac(USER))).toBe(false);
  });

  it('refuses to start without the active key or with short keys', () => {
    expect(() => new AesGcmSealer(keys('k9', [['k1', k1]]), hmacKey)).toThrow(/active seal key/);
    expect(() => new AesGcmSealer(keys('k1', [['k1', Buffer.alloc(16)]]), hmacKey)).toThrow(
      /32 bytes/,
    );
    expect(() => new AesGcmSealer(keys('k1', [['k1', k1]]), Buffer.alloc(8))).toThrow(/32 bytes/);
  });
});
