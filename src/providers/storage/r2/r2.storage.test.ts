import {
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from '@aws-sdk/client-s3';
import type { DeleteObjectsCommand } from '@aws-sdk/client-s3';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { attachmentDisposition, createR2Storage } from './r2.storage';

const config = {
  endpoint: 'https://account.r2.cloudflarestorage.com',
  region: 'auto',
  accessKeyId: 'key',
  secretAccessKey: 'secret',
  publicBucket: 'images',
  privateBucket: 'digital-files',
  publicUrl: 'https://images.example.com',
};

/** Stubs the S3 client; `sent()` lists the commands it was given. */
function stubS3(): { sent: () => unknown[] } {
  const send = vi.spyOn(S3Client.prototype, 'send').mockResolvedValue({} as never);
  return { sent: () => send.mock.calls.map(([command]) => command) };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('createR2Storage', () => {
  it('puts public files in the public bucket with their headers', async () => {
    const { sent } = stubS3();
    const storage = createR2Storage(config);

    await storage.put({
      visibility: 'public',
      key: 'products/p1/i1-640.webp',
      body: Buffer.from('x'),
      contentType: 'image/webp',
      cacheControl: 'public, max-age=31536000, immutable',
    });

    const [command] = sent();
    expect(command).toBeInstanceOf(PutObjectCommand);
    expect((command as PutObjectCommand).input).toMatchObject({
      Bucket: 'images',
      Key: 'products/p1/i1-640.webp',
      ContentType: 'image/webp',
      CacheControl: 'public, max-age=31536000, immutable',
    });
  });

  it('reads the size of an object, and undefined when there is none', async () => {
    const send = vi.spyOn(S3Client.prototype, 'send');
    send.mockResolvedValueOnce({ ContentLength: 2048 } as never);
    const notFound = new S3ServiceException({
      name: 'NotFound',
      $fault: 'client',
      $metadata: { httpStatusCode: 404 },
    });
    send.mockRejectedValueOnce(notFound);
    const storage = createR2Storage(config);

    await expect(storage.stat('private', 'files/a')).resolves.toEqual({ sizeBytes: 2048 });
    await expect(storage.stat('private', 'files/b')).resolves.toBeUndefined();
    const [command] = send.mock.calls[0] ?? [];
    expect(command).toBeInstanceOf(HeadObjectCommand);
    expect((command as HeadObjectCommand).input).toEqual({
      Bucket: 'digital-files',
      Key: 'files/a',
    });
  });

  it('passes on other errors when reading a size', async () => {
    vi.spyOn(S3Client.prototype, 'send').mockRejectedValue(new Error('network down'));

    await expect(createR2Storage(config).stat('public', 'x')).rejects.toThrow('network down');
  });

  it('deletes private files in batches of 1000 keys', async () => {
    const { sent } = stubS3();
    const storage = createR2Storage(config);
    const keys = Array.from({ length: 1001 }, (_, index) => `files/${index}`);

    await storage.remove('private', keys);

    expect(sent()).toHaveLength(2);
    const [first, second] = sent() as DeleteObjectsCommand[];
    expect(first?.input.Bucket).toBe('digital-files');
    expect(first?.input.Delete?.Objects).toHaveLength(1000);
    expect(second?.input.Delete?.Objects).toEqual([{ Key: 'files/1000' }]);
  });

  it('sends nothing when there is nothing to delete', async () => {
    const { sent } = stubS3();

    await createR2Storage(config).remove('public', []);

    expect(sent()).toHaveLength(0);
  });

  it('builds public URLs from the public base URL', () => {
    const storage = createR2Storage(config);

    expect(storage.publicUrl('products/p1/i1-640.webp')).toBe(
      'https://images.example.com/products/p1/i1-640.webp',
    );
  });

  it('signs download URLs for the private bucket that expire and keep the file name', async () => {
    const storage = createR2Storage(config);

    const url = new URL(
      await storage.signedDownloadUrl('files/f1', { expiresInSeconds: 900, filename: 'guide.pdf' }),
    );

    expect(url.pathname).toBe('/digital-files/files/f1');
    expect(url.searchParams.get('X-Amz-Expires')).toBe('900');
    expect(url.searchParams.get('response-content-disposition')).toContain('guide.pdf');
  });
});

describe('attachmentDisposition', () => {
  it('keeps ASCII names as they are', () => {
    expect(attachmentDisposition('guide.pdf')).toBe(
      `attachment; filename="guide.pdf"; filename*=UTF-8''guide.pdf`,
    );
  });

  it('adds the exact UTF-8 name and a safe fallback when the name has other characters', () => {
    expect(attachmentDisposition('Résep "kopi".pdf')).toBe(
      `attachment; filename="R_sep _kopi_.pdf"; filename*=UTF-8''R%C3%A9sep%20%22kopi%22.pdf`,
    );
  });
});
