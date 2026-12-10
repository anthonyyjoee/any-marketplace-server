import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';

import sharp from 'sharp';

import type { PrismaClient } from '@/generated/prisma/client';
import { uploadImage } from '@/modules/uploads/uploads.service';

import { demoProducts } from './demo-data';

/** Real photos named `<Indonesian slug>.<ext>` here replace the generated placeholders. */
const PHOTO_DIR = new URL('./images/', import.meta.url);
const PHOTO_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp'];

const PLACEHOLDER_SIZE = 1280;
const TITLE_LINE_CHARS = 16;
const CATEGORY_COLORS: Record<string, string> = {
  kopi: '#6f4e37',
  teh: '#55704a',
  'alat-seduh': '#46525e',
  'e-book': '#8c5a3c',
};
const DEFAULT_COLOR = '#5c5c5c';

export type ImageSeedProduct = {
  id: string;
  slugId: string;
  nameId: string;
  nameEn: string;
  categorySlug: string | null;
};

/** Splits a title into lines of at most `maxChars` (longer single words keep their own line). */
export function wrapWords(text: string, maxChars: number): string[] {
  const lines: string[] = [];
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const last = lines.at(-1);
    if (last !== undefined && `${last} ${word}`.length <= maxChars)
      lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines;
}

function escapeXml(text: string): string {
  return text.replace(/[<>&"']/g, (char) => `&#${char.charCodeAt(0)};`);
}

/** A square product placeholder: the name in white on the category's colour. */
export async function placeholderImage(title: string, color: string): Promise<Buffer> {
  const lines = wrapWords(title, TITLE_LINE_CHARS);
  const lineHeight = 120;
  const top = PLACEHOLDER_SIZE / 2 - ((lines.length - 1) * lineHeight) / 2;
  const text = lines
    .map(
      (line, index) =>
        `<text x="50%" y="${top + index * lineHeight}" text-anchor="middle" dominant-baseline="middle">${escapeXml(line)}</text>`,
    )
    .join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${PLACEHOLDER_SIZE}" height="${PLACEHOLDER_SIZE}">
  <rect width="100%" height="100%" fill="${color}"/>
  <circle cx="${PLACEHOLDER_SIZE}" cy="0" r="520" fill="#ffffff" fill-opacity="0.08"/>
  <circle cx="0" cy="${PLACEHOLDER_SIZE}" r="420" fill="#ffffff" fill-opacity="0.06"/>
  <g fill="#ffffff" font-family="sans-serif" font-size="96" font-weight="600">${text}</g>
</svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

async function demoPhoto(product: ImageSeedProduct): Promise<Buffer> {
  for (const extension of PHOTO_EXTENSIONS) {
    const photo = new URL(`${product.slugId}.${extension}`, PHOTO_DIR);
    if (existsSync(photo)) return readFile(photo);
  }
  const color = CATEGORY_COLORS[product.categorySlug ?? ''] ?? DEFAULT_COLOR;
  return placeholderImage(product.nameId, color);
}

/**
 * Gives every product without images one, uploaded through the storage provider like an admin
 * upload. Products that already have images are left alone, so running it again uploads nothing.
 * Returns how many images were added.
 */
export async function seedDemoImages(
  prisma: PrismaClient,
  products: ImageSeedProduct[],
): Promise<number> {
  let added = 0;
  for (const product of products) {
    if ((await prisma.productImage.count({ where: { productId: product.id } })) > 0) continue;
    const image = await uploadImage(await demoPhoto(product));
    await prisma.productImage.create({
      data: { productId: product.id, url: image.url, altId: product.nameId, altEn: product.nameEn },
    });
    added += 1;
  }
  return added;
}

/** Gives each demo product without images its demo image; returns how many were added. */
export async function seedDemoProductImages(prisma: PrismaClient): Promise<number> {
  const products = await prisma.product.findMany({
    where: { slugId: { in: demoProducts.map((product) => product.slug.id) } },
    select: {
      id: true,
      slugId: true,
      nameId: true,
      nameEn: true,
      category: { select: { slugId: true } },
    },
  });
  return seedDemoImages(
    prisma,
    products.map(({ category, ...product }) => ({
      ...product,
      categorySlug: category?.slugId ?? null,
    })),
  );
}
