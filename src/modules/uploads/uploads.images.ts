import sharp from 'sharp';

import { AppError } from '@/lib/errors/app-error';

import {
  IMAGE_INPUT_FORMATS,
  IMAGE_WIDTHS,
  MAX_IMAGE_PIXELS,
  WEBP_QUALITY,
} from './uploads.constants';

export type ImageVariant = { width: number; body: Buffer };

function isInputFormat(format: string | undefined): boolean {
  return IMAGE_INPUT_FORMATS.some((allowed) => allowed === format);
}

/**
 * The image as WebP at every stored width, turned upright from its EXIF orientation and without
 * metadata (no camera or location data). Smaller images are never enlarged.
 * Throws UNSUPPORTED_MEDIA_TYPE for anything that isn't a JPEG, PNG, WebP, AVIF or HEIC image.
 */
export async function toWebpVariants(input: Buffer): Promise<ImageVariant[]> {
  const image = sharp(input, { limitInputPixels: false });
  const metadata = await image.metadata().catch(() => undefined);
  if (!metadata || !isInputFormat(metadata.format)) {
    throw new AppError(
      'UNSUPPORTED_MEDIA_TYPE',
      415,
      'Upload a JPEG, PNG, WebP, AVIF or HEIC image',
    );
  }
  if (metadata.width * metadata.height > MAX_IMAGE_PIXELS) {
    throw new AppError('PAYLOAD_TOO_LARGE', 413, 'Image has too many pixels', {
      maxPixels: MAX_IMAGE_PIXELS,
    });
  }

  return Promise.all(
    IMAGE_WIDTHS.map(async (width) => ({
      width,
      body: await image
        .clone()
        .rotate()
        .resize({ width, withoutEnlargement: true })
        .webp({ quality: WEBP_QUALITY })
        .toBuffer(),
    })),
  );
}
