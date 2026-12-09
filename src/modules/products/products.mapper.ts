import type { DigitalAsset, ProductImage } from '@/generated/prisma/client';
import { toApiAmount } from '@/lib/money';

import { LOW_KEY_THRESHOLD } from './products.constants';
import type { ProductDetail, ProductListRow } from './products.repository';
import type {
  AdminDigitalFileResponse,
  AdminProductImageResponse,
  AdminProductListItem,
  AdminProductResponse,
  AdminVariantResponse,
  LicenseKeyPoolResponse,
} from './products.schemas';
import { splitsStock } from './products.variants';
import type { ProductOption } from './products.variants';

type DetailVariant = ProductDetail['variants'][number];

export function toAdminVariant(variant: DetailVariant): AdminVariantResponse {
  return {
    id: variant.id,
    sku: variant.sku,
    optionValues: variant.optionValues as Record<string, string>,
    price: toApiAmount(variant.price),
    compareAtPrice: variant.compareAtPrice === null ? null : toApiAmount(variant.compareAtPrice),
    stock: variant.stockPool.stock,
    stockPoolId: variant.stockPoolId,
    weightG: variant.weightG,
    lengthCm: variant.lengthCm,
    widthCm: variant.widthCm,
    heightCm: variant.heightCm,
    isActive: variant.isActive,
    sort: variant.sort,
  };
}

/** The option value an image is shown for, if any. */
export function imageOption(image: {
  optionKey: string | null;
  optionValue: string | null;
}): { key: string; value: string } | null {
  return image.optionKey === null || image.optionValue === null
    ? null
    : { key: image.optionKey, value: image.optionValue };
}

export function toAdminImage(image: ProductImage): AdminProductImageResponse {
  return {
    id: image.id,
    url: image.url,
    alt: { id: image.altId, en: image.altEn },
    option: imageOption(image),
    sort: image.sort,
  };
}

export function toAdminDigitalFile(file: DigitalAsset): AdminDigitalFileResponse {
  return {
    id: file.id,
    filename: file.filename,
    // Uploads are at most 100 MiB, far below Number.MAX_SAFE_INTEGER.
    sizeBytes: Number(file.sizeBytes),
    createdAt: file.createdAt.toISOString(),
  };
}

/** How many unused license keys are left, and whether that is few enough to warn about. */
export function toKeyPool(available: number): LicenseKeyPoolResponse {
  return { available, low: available < LOW_KEY_THRESHOLD };
}

/** The admin shape of a product: every language, image, variant and file. */
export function toAdminProduct(product: ProductDetail): AdminProductResponse {
  return {
    id: product.id,
    type: product.type,
    status: product.status,
    digitalDelivery: product.digitalDelivery,
    categoryId: product.categoryId,
    name: { id: product.nameId, en: product.nameEn },
    slug: { id: product.slugId, en: product.slugEn },
    description: { id: product.descriptionId, en: product.descriptionEn },
    seo: {
      title: { id: product.seoTitleId, en: product.seoTitleEn },
      description: { id: product.seoDescriptionId, en: product.seoDescriptionEn },
    },
    images: product.images.map(toAdminImage),
    options: (product.options as ProductOption[]).map((option) => ({
      ...option,
      splitsStock: splitsStock(option),
    })),
    variants: product.variants.map(toAdminVariant),
    digitalFiles: product.digitalAssets.map(toAdminDigitalFile),
    licenseKeys:
      product.digitalDelivery === 'license_key' ? toKeyPool(product._count.licenseKeys) : null,
    createdAt: product.createdAt.toISOString(),
    updatedAt: product.updatedAt.toISOString(),
  };
}

/** The stock of the variants' pools, each counted once however many variants share it. */
function poolTotal(variants: { stockPoolId: string; stockPool: { stock: number } }[]): number {
  const pools = new Map(variants.map((variant) => [variant.stockPoolId, variant.stockPool.stock]));
  return [...pools.values()].reduce((sum, stock) => sum + stock, 0);
}

/** A row of the admin product list: price range and stock over the active variants. */
export function toAdminProductListItem(product: ProductListRow): AdminProductListItem {
  const active = product.variants.filter((variant) => variant.isActive);
  const prices = active.map((variant) => toApiAmount(variant.price));
  return {
    id: product.id,
    type: product.type,
    status: product.status,
    categoryId: product.categoryId,
    name: { id: product.nameId, en: product.nameEn },
    imageUrl: product.images[0]?.url ?? null,
    priceMin: prices.length > 0 ? Math.min(...prices) : 0,
    priceMax: prices.length > 0 ? Math.max(...prices) : 0,
    totalStock: poolTotal(active),
    variantCount: product.variants.length,
    updatedAt: product.updatedAt.toISOString(),
  };
}
