import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';
import { AppError, err, ok, type Result } from '@je-solar/kernel';
import type { CustomerSealer, SealedValue } from '../application/ports.js';

export interface SealKeys {
  readonly activeKeyId: string;
  /** Each key is 32 bytes (AES-256). */
  readonly keys: ReadonlyMap<string, Buffer>;
}

const IV_BYTES = 12;
const TAG_BYTES = 16;
const KEY_BYTES = 32;

/**
 * AES-256-GCM sealing with the row's context as additional authenticated data (ADR 0001 §3): a
 * ciphertext copied to another row fails to open. The HMAC (SHA-256) gives a stable, keyed
 * pseudonym for limits without storing the id in the clear.
 */
export class AesGcmSealer implements CustomerSealer {
  readonly #keys: SealKeys;
  readonly #hmacKey: Buffer;

  constructor(keys: SealKeys, hmacKey: Buffer) {
    const active = keys.keys.get(keys.activeKeyId);
    if (active === undefined) throw new Error('The active seal key is missing');
    for (const key of [...keys.keys.values(), hmacKey]) {
      if (key.length !== KEY_BYTES) throw new Error('Seal and HMAC keys must be 32 bytes');
    }
    this.#keys = keys;
    this.#hmacKey = hmacKey;
  }

  seal(plaintext: string, context: string): SealedValue {
    const key = this.#keys.keys.get(this.#keys.activeKeyId);
    /* c8 ignore next -- the constructor guarantees the active key */
    if (key === undefined) throw new Error('The active seal key is missing');
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv('aes-256-gcm', key, iv, { authTagLength: TAG_BYTES });
    cipher.setAAD(Buffer.from(context, 'utf8'));
    const body = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    return {
      keyId: this.#keys.activeKeyId,
      ciphertext: Buffer.concat([iv, body, cipher.getAuthTag()]),
    };
  }

  open(sealed: SealedValue, context: string): Result<string, AppError> {
    const key = this.#keys.keys.get(sealed.keyId);
    if (key === undefined) {
      return err(new AppError('CONFIG_INVALID', `Seal key ${sealed.keyId} is not configured`));
    }
    const data = sealed.ciphertext;
    if (data.length < IV_BYTES + TAG_BYTES) {
      return err(new AppError('INTERNAL', 'Sealed value is too short'));
    }
    try {
      const decipher = createDecipheriv('aes-256-gcm', key, data.subarray(0, IV_BYTES), {
        authTagLength: TAG_BYTES,
      });
      decipher.setAAD(Buffer.from(context, 'utf8'));
      decipher.setAuthTag(data.subarray(data.length - TAG_BYTES));
      const plain = Buffer.concat([
        decipher.update(data.subarray(IV_BYTES, data.length - TAG_BYTES)),
        decipher.final(),
      ]);
      return ok(plain.toString('utf8'));
    } catch (cause) {
      return err(new AppError('INTERNAL', 'Sealed value failed authentication', { cause }));
    }
  }

  hmac(value: string): Buffer {
    return createHmac('sha256', this.#hmacKey).update(value, 'utf8').digest();
  }
}
