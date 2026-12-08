/** Widths stored for every image. The client's image loader lists the same ones. */
export const IMAGE_WIDTHS = [320, 640, 960, 1280] as const;

export const WEBP_QUALITY = 80;

/** Formats accepted as uploads; `heif` covers AVIF and iPhone HEIC photos. SVG is refused. */
export const IMAGE_INPUT_FORMATS = ['jpeg', 'png', 'webp', 'heif'] as const;

/** Refuses images that decode to more pixels than a 40-megapixel photo (decompression bombs). */
export const MAX_IMAGE_PIXELS = 40_000_000;

/** Folder of uploaded images in the public bucket. */
export const IMAGE_KEY_PREFIX = 'uploads';

/** Stored images never change (a new upload gets a new id), so browsers and the CDN keep them. */
export const IMMUTABLE_CACHE_CONTROL = 'public, max-age=31536000, immutable';
