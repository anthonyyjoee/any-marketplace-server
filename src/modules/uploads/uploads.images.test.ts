import sharp from 'sharp';
import { describe, expect, it } from 'vitest';

import { toWebpVariants } from './uploads.images';

function solidImage(width: number, height: number): ReturnType<typeof sharp> {
  return sharp({ create: { width, height, channels: 3, background: '#6b4f3a' } });
}

async function sizeOf(body: Buffer): Promise<{ format?: string; width: number; height: number }> {
  const { format, width, height } = await sharp(body).metadata();
  return { format, width, height };
}

describe('toWebpVariants', () => {
  it('makes a WebP for every stored width when the image is large enough', async () => {
    const input = await solidImage(2000, 1000).jpeg().toBuffer();

    const variants = await toWebpVariants(input);

    expect(variants.map((variant) => variant.width)).toEqual([320, 640, 960, 1280]);
    expect(await sizeOf(variants[1]?.body ?? Buffer.alloc(0))).toEqual({
      format: 'webp',
      width: 640,
      height: 320,
    });
  });

  it('never enlarges a small image', async () => {
    const input = await solidImage(500, 500).png().toBuffer();

    const variants = await toWebpVariants(input);

    const widths = await Promise.all(variants.map(async ({ body }) => (await sizeOf(body)).width));
    expect(widths).toEqual([320, 500, 500, 500]);
  });

  it('turns photos upright from their EXIF orientation and drops the metadata', async () => {
    // Orientation 6: stored landscape, shown rotated 90° clockwise (a phone held upright).
    const input = await solidImage(300, 200).jpeg().withMetadata({ orientation: 6 }).toBuffer();

    const [smallest] = await toWebpVariants(input);

    const output = await sharp(smallest?.body).metadata();
    expect({ width: output.width, height: output.height }).toEqual({ width: 200, height: 300 });
    expect(output.orientation).toBeUndefined();
    expect(output.exif).toBeUndefined();
  });

  it('throws UNSUPPORTED_MEDIA_TYPE when the file is not an image', async () => {
    await expect(toWebpVariants(Buffer.from('not an image'))).rejects.toMatchObject({
      code: 'UNSUPPORTED_MEDIA_TYPE',
      status: 415,
    });
  });

  it('throws UNSUPPORTED_MEDIA_TYPE for SVG, which can carry scripts', async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>');

    await expect(toWebpVariants(svg)).rejects.toMatchObject({ code: 'UNSUPPORTED_MEDIA_TYPE' });
  });

  it('throws PAYLOAD_TOO_LARGE when the image has more than 40 megapixels', async () => {
    const input = await solidImage(8000, 5001).png({ compressionLevel: 9 }).toBuffer();

    await expect(toWebpVariants(input)).rejects.toMatchObject({
      code: 'PAYLOAD_TOO_LARGE',
      status: 413,
    });
  });
});
