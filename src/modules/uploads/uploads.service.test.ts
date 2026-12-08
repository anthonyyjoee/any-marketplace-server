import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { setStorage } from '@/providers/storage/storage';
import { createFakeStorage } from '@test/fakes/storage';
import type { FakeStorage } from '@test/fakes/storage';

import { uploadImage } from './uploads.service';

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
