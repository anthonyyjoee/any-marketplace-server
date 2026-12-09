import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  hkdfSync,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';

import { env } from '@/config/env';

const ALGORITHM = 'aes-256-gcm';
const IV_BYTES = 12;
const TAG_BYTES = 16;
/** Leads every stored value, so a later key or algorithm can be told apart. */
const FORMAT = 'v1';
/** 128 bits of HMAC-SHA256: short enough for a URL, far beyond guessing. */
const SIGNATURE_BYTES = 16;

type Keys = { encryption: Buffer; fingerprint: Buffer; signing: Buffer };
let keys: Keys | undefined;

/** One key per purpose, derived from ENCRYPTION_KEY, so neither use weakens the other. */
function derivedKeys(): Keys {
  if (!keys) {
    const secret = Buffer.from(env.ENCRYPTION_KEY, 'base64');
    const derive = (purpose: string): Buffer =>
      Buffer.from(hkdfSync('sha256', secret, Buffer.alloc(0), purpose, 32));
    keys = {
      encryption: derive('encryption'),
      fingerprint: derive('fingerprint'),
      signing: derive('signing'),
    };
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

function signatureOf(value: string): Buffer {
  return createHmac('sha256', derivedKeys().signing)
    .update(value, 'utf8')
    .digest()
    .subarray(0, SIGNATURE_BYTES);
}

/**
 * Signs text handed out in a link, so it can be trusted when it comes back: `<text>.<signature>`.
 * The text itself stays readable; sign only what may be seen.
 */
export function signValue(value: string): string {
  return `${value}.${signatureOf(value).toString('base64url')}`;
}

/** The text `signValue` signed; null when the signature is missing or doesn't match. */
export function readSignedValue(signed: string): string | null {
  const dot = signed.lastIndexOf('.');
  if (dot <= 0) return null;
  const value = signed.slice(0, dot);
  const given = Buffer.from(signed.slice(dot + 1), 'base64url');
  const expected = signatureOf(value);
  return given.length === expected.length && timingSafeEqual(given, expected) ? value : null;
}
