import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';

import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { errorHandler } from '@/lib/errors/error-handler';

import { cleanFilename, receivedFile, receiveFile, tempFilePath } from './upload';
import type { ReceivedFile } from './upload';

const MAX_BYTES = 16;

// Echoes what receiveFile accepted. Disk checks stay in the tests, outside the route.
const app = express();
app.post('/upload', receiveFile('file', MAX_BYTES), (req, res) => {
  res.json({ ...receivedFile(req), body: req.body as unknown });
});
app.use(errorHandler);

type UploadBody = ReceivedFile & { body: unknown };
type ErrorBody = { error: { code: string } };

describe('receiveFile', () => {
  it('accepts the file with its UTF-8 name and passes the other fields on', async () => {
    const response = await request(app)
      .post('/upload')
      .field('kind', 'digital-file')
      .attach('file', Buffer.from('hello'), {
        filename: 'Resep Kopi – Édisi 2.pdf',
        contentType: 'application/pdf',
      });

    const body = response.body as UploadBody;
    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      originalName: 'Resep Kopi – Édisi 2.pdf',
      size: 5,
      mimeType: 'application/pdf',
      body: { kind: 'digital-file' },
    });
  });

  it('deletes the temporary file once the response is sent', async () => {
    const response = await request(app)
      .post('/upload')
      .attach('file', Buffer.from('hello'), 'a.txt');

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(existsSync((response.body as UploadBody).path)).toBe(false);
  });

  it('returns PAYLOAD_TOO_LARGE when the file is over the limit', async () => {
    const response = await request(app)
      .post('/upload')
      .attach('file', Buffer.alloc(MAX_BYTES + 1), 'big.bin');

    expect(response.status).toBe(413);
    expect((response.body as ErrorBody).error.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('returns VALIDATION_ERROR when no file is sent', async () => {
    const response = await request(app).post('/upload').field('kind', 'image');

    expect(response.status).toBe(400);
    expect((response.body as ErrorBody).error.code).toBe('VALIDATION_ERROR');
  });

  it('returns VALIDATION_ERROR when the file is in another field', async () => {
    const response = await request(app).post('/upload').attach('other', Buffer.from('x'), 'a.txt');

    expect(response.status).toBe(400);
    expect((response.body as ErrorBody).error.code).toBe('VALIDATION_ERROR');
  });
});

describe('tempFilePath', () => {
  it('accepts files in the temporary folder', () => {
    const path = `${tmpdir()}/2f1c9a`;

    expect(tempFilePath(path)).toBe(resolve(path));
  });

  it('refuses paths that leave the temporary folder', () => {
    expect(() => tempFilePath(`${tmpdir()}/../etc/passwd`)).toThrow(/outside the temporary folder/);
    expect(() => tempFilePath(tmpdir())).toThrow(/outside the temporary folder/);
  });
});

describe('cleanFilename', () => {
  it('drops folders and control characters', () => {
    expect(cleanFilename('C:\\Users\\siti\\..\\guide\u0007.pdf')).toBe('guide.pdf');
    expect(cleanFilename('../../etc/passwd')).toBe('passwd');
  });

  it('falls back to "file" when nothing is left', () => {
    expect(cleanFilename(' \u0000 ')).toBe('file');
  });
});
