import type { DigitalDelivery, ProductType } from '@/generated/prisma/client';
import type { Locale } from '@/lib/localized';
import { toApiAmount } from '@/lib/money';

import type { StoreListRow } from './products.public.repository';
import type { PublicProductListItem } from './products.public.schemas';

type Sellable = {
  type: ProductType;
  digitalDelivery: DigitalDelivery | null;
  /** Unused license keys. */
  _count: { licenseKeys: number };
};

/**
 * Whether a variant on sale can be bought now: a physical one needs stock, a license-key one an
 * unused key; a file can be sold any number of times.
 */
export function canBuy(product: Sellable, variant: { stock: number }): boolean {
  if (product.type === 'physical') return variant.stock > 0;
  if (product.digitalDelivery === 'license_key') return product._count.licenseKeys > 0;
  return true;
}

/** A store list row in one language: price range over the variants on sale, sold-out flag. */
export function toPublicProductListItem(row: StoreListRow, locale: Locale): PublicProductListItem {
  const name = locale === 'id' ? row.nameId : row.nameEn;
  const [image] = row.images;
  // Variants come cheapest first, so the first one sets the price shown.
  const [cheapest] = row.variants;
  const prices = row.variants.map((variant) => toApiAmount(variant.price));
  return {
    id: row.id,
    type: row.type,
    slug: locale === 'id' ? row.slugId : row.slugEn,
    name,
    categoryId: row.categoryId,
    image: image
      ? { url: image.url, alt: (locale === 'id' ? image.altId : image.altEn) || name }
      : null,
    price: cheapest ? toApiAmount(cheapest.price) : 0,
    priceMax: prices.length > 0 ? Math.max(...prices) : 0,
    compareAtPrice: cheapest?.compareAtPrice ? toApiAmount(cheapest.compareAtPrice) : null,
    soldOut: !row.variants.some((variant) => canBuy(row, variant)),
  };
}
