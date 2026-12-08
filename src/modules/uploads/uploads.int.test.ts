import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createApp } from '@/app';
import { getStorage } from '@/providers/storage/storage';
import { createSignedInAdmin, createSignedInUser, deleteUser } from '@test/factories/auth';
import type { SignedInUser } from '@test/factories/auth';

import type { UploadResponse } from './uploads.schemas';

const app = createApp();
let admin: SignedInUser;
let customer: SignedInUser;
const storedImages: string[] = [];
const storedFiles: string[] = [];

beforeAll(async () => {
  [admin, customer] = await Promise.all([createSignedInAdmin(), createSignedInUser()]);
});

afterAll(async () => {
  const storage = getStorage();
  await Promise.all([
    storage.remove('public', storedImages),
    storage.remove('private', storedFiles),
    deleteUser(admin.id),
    deleteUser(customer.id),
  ]);
});

type ErrorBody = { error: { code: string } };

function upload(user: SignedInUser | null, kind: string): request.Test {
  const req = request(app).post('/api/v1/admin/uploads').field('kind', kind);
  return user ? req.auth(user.accessToken, { type: 'bearer' }) : req;
}

describe('POST /api/v1/admin/uploads', () => {
  it('stores an image as WebP at every width and returns its base URL', async () => {
    const photo = await sharp({
      create: { width: 1500, height: 1000, channels: 3, background: '#8a5a44' },
    })
      .jpeg()
      .toBuffer();

    const response = await upload(admin, 'image').attach('file', photo, 'kopi.jpg');

    expect(response.status).toBe(201);
    const image = (response.body as { data: Extract<UploadResponse, { kind: 'image' }> }).data;
    for (const width of [320, 640, 960, 1280])
      storedImages.push(`uploads/${image.id}-${width}.webp`);
    const served = await fetch(`${image.url}-640.webp`);
    expect(served.status).toBe(200);
    expect(served.headers.get('content-type')).toBe('image/webp');
    expect((await sharp(Buffer.from(await served.arrayBuffer())).metadata()).width).toBe(640);
  });

  it('stores a digital file privately under its original name', async () => {
    const response = await upload(admin, 'digital-file').attach('file', Buffer.from('%PDF-1.7'), {
      filename: 'Panduan Seduh – V60.pdf',
      contentType: 'application/pdf',
    });

    expect(response.status).toBe(201);
    const file = (response.body as { data: Extract<UploadResponse, { kind: 'digital-file' }> })
      .data;
    storedFiles.push(file.storageKey);
    expect(file).toEqual({
      kind: 'digital-file',
      storageKey: expect.stringMatching(/^files\/[0-9a-f-]{36}$/) as string,
      filename: 'Panduan Seduh – V60.pdf',
      sizeBytes: 8,
      contentType: 'application/pdf',
    });
    const download = await fetch(
      await getStorage().signedDownloadUrl(file.storageKey, {
        expiresInSeconds: 60,
        filename: file.filename,
      }),
    );
    expect(await download.text()).toBe('%PDF-1.7');
  });

  it('returns UNSUPPORTED_MEDIA_TYPE when an image upload is not an image', async () => {
    const response = await upload(admin, 'image').attach('file', Buffer.from('hello'), 'a.jpg');

    expect(response.status).toBe(415);
    expect((response.body as ErrorBody).error.code).toBe('UNSUPPORTED_MEDIA_TYPE');
  });

  it('returns PAYLOAD_TOO_LARGE when an image is over 10 MiB', async () => {
    const response = await upload(admin, 'image').attach(
      'file',
      Buffer.alloc(10 * 1024 * 1024 + 1),
      'huge.png',
    );

    expect(response.status).toBe(413);
    expect((response.body as ErrorBody).error.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('returns VALIDATION_ERROR when the kind is missing or unknown', async () => {
    const response = await upload(admin, 'video').attach('file', Buffer.from('x'), 'a.mp4');

    expect(response.status).toBe(400);
    expect((response.body as ErrorBody).error.code).toBe('VALIDATION_ERROR');
  });

  it('returns FORBIDDEN for customers and UNAUTHENTICATED without a token', async () => {
    const [asCustomer, asGuest] = await Promise.all([
      upload(customer, 'image').attach('file', Buffer.from('x'), 'a.jpg'),
      upload(null, 'image').attach('file', Buffer.from('x'), 'a.jpg'),
    ]);

    expect(asCustomer.status).toBe(403);
    expect((asCustomer.body as ErrorBody).error.code).toBe('FORBIDDEN');
    expect(asGuest.status).toBe(401);
    expect((asGuest.body as ErrorBody).error.code).toBe('UNAUTHENTICATED');
  });
});
