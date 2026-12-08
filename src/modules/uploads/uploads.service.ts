import { randomUUID } from 'node:crypto';

import { getStorage } from '@/providers/storage/storage';

import { IMAGE_KEY_PREFIX, IMMUTABLE_CACHE_CONTROL } from './uploads.constants';
import { toWebpVariants } from './uploads.images';

export type UploadedImage = {
  id: string;
  /** Base URL without a size; each width is at `<url>-<width>.webp`. */
  url: string;
};

/** The storage key of one width of an image. */
export function imageKey(baseKey: string, width: number): string {
  return `${baseKey}-${width}.webp`;
}

/** Stores an image in the public bucket as WebP at every width. */
export async function uploadImage(input: Buffer): Promise<UploadedImage> {
  const variants = await toWebpVariants(input);
  const id = randomUUID();
  const baseKey = `${IMAGE_KEY_PREFIX}/${id}`;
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
