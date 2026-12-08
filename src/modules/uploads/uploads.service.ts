import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile } from 'node:fs/promises';

import { AppError } from '@/lib/errors/app-error';
import type { ReceivedFile } from '@/lib/upload';
import { getStorage } from '@/providers/storage/storage';

import {
  DIGITAL_FILE_KEY_PREFIX,
  IMAGE_KEY_PREFIX,
  IMMUTABLE_CACHE_CONTROL,
  MAX_IMAGE_BYTES,
} from './uploads.constants';
import type { UPLOAD_KINDS } from './uploads.constants';
import { toWebpVariants } from './uploads.images';
import type { UploadResponse } from './uploads.schemas';

export type UploadedImage = {
  id: string;
  /** Base URL without a size; each width is at `<url>-<width>.webp`. */
  url: string;
};

/** The storage key of one width of an image. */
export function imageKey(baseKey: string, width: number): string {
  return `${baseKey}-${width}.webp`;
}

function imageBaseKey(id: string): string {
  return `${IMAGE_KEY_PREFIX}/${id}`;
}

/** The base URL of an uploaded image, from the id the upload returned. */
export function uploadedImageUrl(id: string): string {
  return getStorage().publicUrl(imageBaseKey(id));
}

const ID_AT_END = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Whether a URL is the base URL of an uploaded image, exactly as `uploadedImageUrl` makes it. */
export function isUploadedImageUrl(url: string): boolean {
  const id = ID_AT_END.exec(url)?.[0];
  return id !== undefined && uploadedImageUrl(id) === url;
}

/** Stores an image in the public bucket as WebP at every width. */
export async function uploadImage(input: Buffer): Promise<UploadedImage> {
  const variants = await toWebpVariants(input);
  const id = randomUUID();
  const baseKey = imageBaseKey(id);
  const storage = getStorage();

  await Promise.all(
    variants.map(({ width, body }) =>
      storage.put({
        visibility: 'public',
        key: imageKey(baseKey, width),
        body,
        contentLength: body.length,
        contentType: 'image/webp',
        cacheControl: IMMUTABLE_CACHE_CONTROL,
      }),
    ),
  );
  return { id, url: storage.publicUrl(baseKey) };
}

const DIGITAL_FILE_KEY = new RegExp(`^${DIGITAL_FILE_KEY_PREFIX}/[0-9a-f-]{36}$`);

/** The size of a digital file uploaded earlier, or undefined when there is no such upload. */
export async function uploadedFileSize(storageKey: string): Promise<number | undefined> {
  if (!DIGITAL_FILE_KEY.test(storageKey)) return undefined;
  const object = await getStorage().stat('private', storageKey);
  return object?.sizeBytes;
}

/** Deletes an uploaded digital file from private storage. */
export async function deleteUploadedFile(storageKey: string): Promise<void> {
  await getStorage().remove('private', [storageKey]);
}

/** Stores a digital product in the private bucket, streamed from disk. */
async function storeDigitalFile(file: ReceivedFile): Promise<UploadResponse> {
  const storageKey = `${DIGITAL_FILE_KEY_PREFIX}/${randomUUID()}`;
  await getStorage().put({
    visibility: 'private',
    key: storageKey,
    body: createReadStream(file.path),
    contentLength: file.size,
    contentType: file.mimeType,
  });
  return {
    kind: 'digital-file',
    storageKey,
    filename: file.originalName,
    sizeBytes: file.size,
    contentType: file.mimeType,
  };
}

/**
 * Stores an admin upload: images publicly as WebP at every width (413 over 10 MiB, 415 if not an
 * accepted image), digital files privately as they are.
 */
export async function storeUpload(
  kind: (typeof UPLOAD_KINDS)[number],
  file: ReceivedFile,
): Promise<UploadResponse> {
  if (kind === 'digital-file') return storeDigitalFile(file);
  if (file.size > MAX_IMAGE_BYTES) {
    throw new AppError('PAYLOAD_TOO_LARGE', 413, 'Image is too large', {
      maxBytes: MAX_IMAGE_BYTES,
    });
  }
  const image = await uploadImage(await readFile(file.path));
  return { kind: 'image', ...image };
}
