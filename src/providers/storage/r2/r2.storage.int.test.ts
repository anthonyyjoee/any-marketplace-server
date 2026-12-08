import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';

import { afterAll, describe, expect, it } from 'vitest';

import { env } from '@/config/env';

import { createR2Storage } from './r2.storage';

// The local Supabase Storage stands in for R2: same S3 API, same code.
const storage = createR2Storage({
  endpoint: env.STORAGE_ENDPOINT,
  region: env.STORAGE_REGION,
  accessKeyId: env.STORAGE_ACCESS_KEY_ID,
  secretAccessKey: env.STORAGE_SECRET_ACCESS_KEY,
  publicBucket: env.STORAGE_PUBLIC_BUCKET,
  privateBucket: env.STORAGE_PRIVATE_BUCKET,
  publicUrl: env.STORAGE_PUBLIC_URL,
});
const prefix = `test-${randomUUID()}`;

afterAll(async () => {
  await storage.remove('public', [`${prefix}/image.webp`]);
  await storage.remove('private', [`${prefix}/guide.pdf`]);
});

describe('R2 storage (against the local S3-compatible storage)', () => {
  it('stores public files that anyone can fetch', async () => {
    const key = `${prefix}/image.webp`;

    await storage.put({
      visibility: 'public',
      key,
      body: Buffer.from('webp bytes'),
      contentType: 'image/webp',
      cacheControl: 'public, max-age=31536000, immutable',
    });
    const response = await fetch(storage.publicUrl(key));

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/webp');
    expect(await response.text()).toBe('webp bytes');
  });

  it('stores private files that download only through a signed URL', async () => {
    const key = `${prefix}/guide.pdf`;
    const body = Buffer.from('pdf bytes');

    await storage.put({
      visibility: 'private',
      key,
      body: Readable.from(body),
      contentLength: body.length,
      contentType: 'application/pdf',
    });
    const signed = await fetch(
      await storage.signedDownloadUrl(key, { expiresInSeconds: 60, filename: 'Panduan.pdf' }),
    );
    const unsigned = await fetch(`${env.STORAGE_ENDPOINT}/${env.STORAGE_PRIVATE_BUCKET}/${key}`);

    expect(signed.status).toBe(200);
    expect(await signed.text()).toBe('pdf bytes');
    expect(signed.headers.get('content-disposition')).toContain('Panduan.pdf');
    expect(unsigned.ok).toBe(false);
  });

  it('removes files, ignoring keys that do not exist', async () => {
    const key = `${prefix}/removed.webp`;
    await storage.put({
      visibility: 'public',
      key,
      body: Buffer.from('x'),
      contentType: 'image/webp',
    });

    await storage.remove('public', [key, `${prefix}/never-stored.webp`]);

    expect((await fetch(storage.publicUrl(key))).ok).toBe(false);
  });
});
