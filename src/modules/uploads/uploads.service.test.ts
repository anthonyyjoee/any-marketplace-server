import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { ReceivedFile } from '@/lib/upload';
import { setStorage } from '@/providers/storage/storage';
import { createFakeStorage } from '@test/fakes/storage';
import type { FakeStorage } from '@test/fakes/storage';

import {
  deleteUploadedFile,
  isUploadedImageUrl,
  storeUpload,
  uploadedFileSize,
  uploadedImageUrl,
  uploadImage,
} from './uploads.service';

let storage: FakeStorage;

beforeEach(() => {
  storage = createFakeStorage();
  setStorage(storage);
});

afterEach(() => {
  setStorage(undefined);
});

describe('uploadImage', () => {
  it('stores every width as an immutable public WebP and returns the base URL', async () => {
    const input = await sharp({
      create: { width: 1600, height: 900, channels: 3, background: '#000' },
    })
      .jpeg()
      .toBuffer();

    const image = await uploadImage(input);

    expect(image.url).toBe(`https://images.example.test/uploads/${image.id}`);
    expect(uploadedImageUrl(image.id)).toBe(image.url);
    expect([...storage.files.keys()].sort()).toEqual(
      [320, 640, 960, 1280].map((width) => `public/uploads/${image.id}-${width}.webp`).sort(),
    );
    expect(storage.file('public', `uploads/${image.id}-640.webp`)).toMatchObject({
      contentType: 'image/webp',
      cacheControl: 'public, max-age=31536000, immutable',
    });
  });

  it('stores nothing when the file is not an image', async () => {
    await expect(uploadImage(Buffer.from('nope'))).rejects.toMatchObject({
      code: 'UNSUPPORTED_MEDIA_TYPE',
    });

    expect(storage.files.size).toBe(0);
  });
});

async function receivedFile(
  body: Buffer,
  overrides: Partial<ReceivedFile> = {},
): Promise<ReceivedFile> {
  const path = join(await mkdtemp(join(tmpdir(), 'upload-test-')), 'file');
  await writeFile(path, body);
  return {
    path,
    originalName: 'guide.pdf',
    size: body.length,
    mimeType: 'application/pdf',
    ...overrides,
  };
}

describe('isUploadedImageUrl', () => {
  const id = '0b6f3c1e-8a2d-4c5b-9e7f-1a2b3c4d5e6f';

  it('accepts the base URL of an uploaded image', () => {
    expect(isUploadedImageUrl(`https://images.example.test/uploads/${id}`)).toBe(true);
  });

  it('refuses one width of it, other hosts, other folders and other ids', () => {
    for (const url of [
      `https://images.example.test/uploads/${id}-640.webp`,
      `https://elsewhere.example/uploads/${id}`,
      `https://images.example.test/files/${id}`,
      'https://images.example.test/uploads/not-an-id',
    ]) {
      expect(isUploadedImageUrl(url)).toBe(false);
    }
  });
});

describe('storeUpload', () => {
  it('stores a digital file privately as it is', async () => {
    const file = await receivedFile(Buffer.from('%PDF-1.7'));

    const stored = await storeUpload('digital-file', file);

    expect(stored).toMatchObject({ kind: 'digital-file', filename: 'guide.pdf', sizeBytes: 8 });
    const key = stored.kind === 'digital-file' ? stored.storageKey : '';
    expect(storage.file('private', key)).toMatchObject({
      body: Buffer.from('%PDF-1.7'),
      contentLength: 8,
      contentType: 'application/pdf',
    });
  });

  it('stores an image as WebP widths', async () => {
    const png = await sharp({
      create: { width: 400, height: 300, channels: 3, background: '#fff' },
    })
      .png()
      .toBuffer();

    const stored = await storeUpload('image', await receivedFile(png, { mimeType: 'image/png' }));

    expect(stored.kind).toBe('image');
    expect(storage.files.size).toBe(4);
  });

  it('throws PAYLOAD_TOO_LARGE before reading an image over 10 MiB', async () => {
    const file = await receivedFile(Buffer.from('x'), { size: 10 * 1024 * 1024 + 1 });

    await expect(storeUpload('image', file)).rejects.toMatchObject({ code: 'PAYLOAD_TOO_LARGE' });
    expect(storage.files.size).toBe(0);
  });
});

describe('uploadedFileSize and deleteUploadedFile', () => {
  const key = 'files/5f0c1f9e-8f2a-4c3b-9d4e-6a7b8c9d0e1f';

  it('reads the size of an uploaded file and deletes it', async () => {
    await storage.put({
      visibility: 'private',
      key,
      body: Buffer.from('%PDF-1.7'),
      contentType: 'application/pdf',
    });

    expect(await uploadedFileSize(key)).toBe(8);
    await deleteUploadedFile(key);
    expect(await uploadedFileSize(key)).toBeUndefined();
  });

  it('knows nothing of keys outside the uploads folder', async () => {
    await storage.put({
      visibility: 'private',
      key: 'other/secret',
      body: Buffer.from('x'),
      contentType: 'text/plain',
    });

    expect(await uploadedFileSize('other/secret')).toBeUndefined();
    expect(await uploadedFileSize(`${key}/../../other/secret`)).toBeUndefined();
  });
});
