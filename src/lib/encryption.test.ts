import { describe, expect, it } from 'vitest';

import {
  decryptSecret,
  encryptSecret,
  fingerprintSecret,
  readSignedValue,
  signValue,
} from './encryption';

const KEY = 'ABCD-EFGH-1234-5678';

describe('encryptSecret', () => {
  it('round-trips through decryptSecret without storing the text', () => {
    const stored = encryptSecret(KEY);

    expect(stored).toMatch(/^v1\.[\w-]+\.[\w-]+\.[\w-]+$/);
    expect(stored).not.toContain(KEY);
    expect(decryptSecret(stored)).toBe(KEY);
  });

  it('gives a different value each time', () => {
    expect(encryptSecret(KEY)).not.toBe(encryptSecret(KEY));
  });
});

describe('decryptSecret', () => {
  it('refuses a changed value', () => {
    const [format, iv, tag, ciphertext] = encryptSecret(KEY).split('.');
    const flipped = `${ciphertext?.startsWith('A') ? 'B' : 'A'}${ciphertext?.slice(1)}`;

    expect(() => decryptSecret([format, iv, tag, flipped].join('.'))).toThrow();
  });

  it.each(['', 'v2.a.b.c', 'v1.a.b', 'v1.a.b.c.d'])('refuses %j', (stored) => {
    expect(() => decryptSecret(stored)).toThrow('Not an encrypted secret');
  });
});

describe('fingerprintSecret', () => {
  it('is the same for the same text and differs otherwise', () => {
    expect(fingerprintSecret(KEY)).toBe(fingerprintSecret(KEY));
    expect(fingerprintSecret(KEY)).not.toBe(fingerprintSecret(`${KEY}9`));
    expect(fingerprintSecret(KEY)).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('signValue', () => {
  it('round-trips through readSignedValue, always signing the same way', () => {
    const signed = signValue('download.a1');

    expect(signed).toMatch(/^download\.a1\.[\w-]{22}$/);
    expect(signValue('download.a1')).toBe(signed);
    expect(readSignedValue(signed)).toBe('download.a1');
  });

  it.each([
    ['a changed value', (signed: string) => signed.replace('a1', 'a2')],
    [
      'a changed signature',
      (signed: string) => `${signed.slice(0, -1)}${signed.endsWith('A') ? 'B' : 'A'}`,
    ],
    ['a cut signature', (signed: string) => signed.slice(0, -4)],
    ['no signature', () => 'download.a1'],
    ['nothing', () => ''],
  ])('refuses %s', (_case, change) => {
    expect(readSignedValue(change(signValue('download.a1')))).toBeNull();
  });
});
