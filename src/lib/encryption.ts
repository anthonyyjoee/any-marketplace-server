import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from 'node:crypto';

import { env } from '@/config/env';

const ALGORITHM = 'aes-256-gcm';
const IV_BYTES = 12;
const TAG_BYTES = 16;
/** Leads every stored value, so a later key or algorithm can be told apart. */
const FORMAT = 'v1';

type Keys = { encryption: Buffer; fingerprint: Buffer };
let keys: Keys | undefined;

/** One key per purpose, derived from ENCRYPTION_KEY, so neither use weakens the other. */
function derivedKeys(): Keys {
  if (!keys) {
    const secret = Buffer.from(env.ENCRYPTION_KEY, 'base64');
    const derive = (purpose: string): Buffer =>
      Buffer.from(hkdfSync('sha256', secret, Buffer.alloc(0), purpose, 32));
    keys = { encryption: derive('encryption'), fingerprint: derive('fingerprint') };
  }
  return keys;
}

/** Encrypts text for the database: AES-256-GCM, stored as `v1.<iv>.<tag>.<ciphertext>`. */
export function encryptSecret(plain: string): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, derivedKeys().encryption, iv, {
    authTagLength: TAG_BYTES,
  });
  const ciphertext = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const parts = [iv, cipher.getAuthTag(), ciphertext].map((part) => part.toString('base64url'));
  return [FORMAT, ...parts].join('.');
}

/** The text `encryptSecret` stored; throws when the value was changed or isn't one. */
export function decryptSecret(stored: string): string {
  const [format, iv, tag, ciphertext, ...rest] = stored.split('.');
  if (format !== FORMAT || !iv || !tag || ciphertext === undefined || rest.length > 0) {
    throw new Error('Not an encrypted secret');
  }
  const decipher = createDecipheriv(
    ALGORITHM,
    derivedKeys().encryption,
    Buffer.from(iv, 'base64url'),
    { authTagLength: TAG_BYTES },
  );
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  const plain = Buffer.concat([
    decipher.update(Buffer.from(ciphertext, 'base64url')),
    decipher.final(),
  ]);
  return plain.toString('utf8');
}

/**
 * Finds the same text again without storing it: HMAC-SHA256 with a server key, so guesses can't
 * be checked against it the way they can against a plain hash.
 */
export function fingerprintSecret(plain: string): string {
  return createHmac('sha256', derivedKeys().fingerprint).update(plain, 'utf8').digest('hex');
}
