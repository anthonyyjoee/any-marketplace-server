import type { ProductImage, ProductVariant } from '@/generated/prisma/client';
import { toApiAmount } from '@/lib/money';

import type { ProductDetail, ProductListRow } from './products.repository';
import type {
  AdminProductImageResponse,
  AdminProductListItem,
  AdminProductResponse,
  AdminVariantResponse,
} from './products.schemas';
import type { ProductOption } from './products.variants';

export function toAdminVariant(variant: ProductVariant): AdminVariantResponse {
  return {
    id: variant.id,
    sku: variant.sku,
    optionValues: variant.optionValues as Record<string, string>,
    price: toApiAmount(variant.price),
    compareAtPrice: variant.compareAtPrice === null ? null : toApiAmount(variant.compareAtPrice),
    stock: variant.stock,
    weightG: variant.weightG,
    lengthCm: variant.lengthCm,
    widthCm: variant.widthCm,
    heightCm: variant.heightCm,
    isActive: variant.isActive,
    sort: variant.sort,
  };
}

export function toAdminImage(image: ProductImage): AdminProductImageResponse {
  return {
    id: image.id,
    url: image.url,
    alt: { id: image.altId, en: image.altEn },
    sort: image.sort,
  };
}

/** The admin shape of a product: every language, image and variant. */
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
    options: product.options as ProductOption[],
    variants: product.variants.map(toAdminVariant),
    createdAt: product.createdAt.toISOString(),
    updatedAt: product.updatedAt.toISOString(),
  };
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
    totalStock: active.reduce((sum, variant) => sum + variant.stock, 0),
    variantCount: product.variants.length,
    updatedAt: product.updatedAt.toISOString(),
  };
}
