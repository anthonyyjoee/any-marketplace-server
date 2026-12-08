import {
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

import type { StorageProvider, StorageVisibility } from '../storage.provider';

export type R2StorageConfig = {
  endpoint: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  publicBucket: string;
  privateBucket: string;
  /** Base URL of the public bucket, without a trailing slash. */
  publicUrl: string;
};

function isNotFound(error: unknown): boolean {
  return error instanceof S3ServiceException && error.$metadata.httpStatusCode === 404;
}

/** R2's limit on keys per DeleteObjects request (same as S3). */
const DELETE_BATCH_SIZE = 1000;

/**
 * Storage on Cloudflare R2 through its S3-compatible API. The same code runs against the local
 * Supabase Storage, which speaks the same API.
 */
export function createR2Storage(config: R2StorageConfig): StorageProvider {
  const client = new S3Client({
    endpoint: config.endpoint,
    region: config.region,
    credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
    // Bucket in the path, not the host name: R2 and Supabase Storage both accept it.
    forcePathStyle: true,
    // Send checksums only where S3 requires them; S3-compatible services may reject the rest.
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  });
  const bucket = (visibility: StorageVisibility): string =>
    visibility === 'public' ? config.publicBucket : config.privateBucket;

  return {
    async put({ visibility, key, body, contentLength, contentType, cacheControl }) {
      await client.send(
        new PutObjectCommand({
          Bucket: bucket(visibility),
          Key: key,
          Body: body,
          ContentLength: contentLength,
          ContentType: contentType,
          CacheControl: cacheControl,
        }),
      );
    },

    async stat(visibility, key) {
      try {
        const head = await client.send(
          new HeadObjectCommand({ Bucket: bucket(visibility), Key: key }),
        );
        return { sizeBytes: head.ContentLength ?? 0 };
      } catch (error) {
        if (isNotFound(error)) return undefined;
        throw error;
      }
    },

    async remove(visibility, keys) {
      for (let start = 0; start < keys.length; start += DELETE_BATCH_SIZE) {
        const batch = keys.slice(start, start + DELETE_BATCH_SIZE);
        await client.send(
          new DeleteObjectsCommand({
            Bucket: bucket(visibility),
            Delete: { Objects: batch.map((key) => ({ Key: key })), Quiet: true },
          }),
        );
      }
    },

    publicUrl(key) {
      return `${config.publicUrl}/${key}`;
    },

    async signedDownloadUrl(key, { expiresInSeconds, filename }) {
      const command = new GetObjectCommand({
        Bucket: config.privateBucket,
        Key: key,
        ResponseContentDisposition: attachmentDisposition(filename),
      });
      return getSignedUrl(client, command, { expiresIn: expiresInSeconds });
    },
  };
}

/**
 * `Content-Disposition` that saves the file under its original name: an ASCII fallback for old
 * browsers plus the exact UTF-8 name (RFC 6266).
 */
export function attachmentDisposition(filename: string): string {
  const fallback = filename.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}
