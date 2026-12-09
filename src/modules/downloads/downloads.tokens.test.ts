import { randomUUID } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { signValue } from '@/lib/encryption';

import { downloadToken, readDownloadToken } from './downloads.tokens';

const target = { downloadId: randomUUID(), fileId: randomUUID() };

describe('download tokens', () => {
  it('name the download and file they were made for', () => {
    const token = downloadToken(target);

    expect(token).toMatch(/^[\w.-]+$/);
    expect(readDownloadToken(token)).toEqual(target);
  });

  it('refuse a token naming another file', () => {
    const [downloadId, , signature] = downloadToken(target).split('.');

    expect(readDownloadToken(`${downloadId}.${randomUUID()}.${signature}`)).toBeNull();
  });

  it.each([
    ['not signed', `${target.downloadId}.${target.fileId}`],
    ['signed, but not ids', signValue('a.b')],
    ['signed, with a part too many', signValue(`${target.downloadId}.${target.fileId}.x`)],
  ])('refuse a token %s', (_case, token) => {
    expect(readDownloadToken(token)).toBeNull();
  });
});
