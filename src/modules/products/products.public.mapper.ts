import type { DigitalDelivery, ProductType } from '@/generated/prisma/client';
import type { Locale } from '@/lib/localized';
import { toApiAmount } from '@/lib/money';

import { imageOption } from './products.mapper';
import type { StoreListRow, StoreProductRow } from './products.public.repository';
import type { PublicProductListItem, PublicProductResponse } from './products.public.schemas';
import type { OptionValues, ProductOption } from './products.variants';

type Sellable = {
  type: ProductType;
  digitalDelivery: DigitalDelivery | null;
  /** Unused license keys. */
  _count: { licenseKeys: number };
};

/** A variant's stock is its pool's. */
type Stocked = { stockPool: { stock: number } };
type SaleVariant = Stocked & { price: bigint; compareAtPrice: bigint | null };
type StoreImage = { url: string; altId: string; altEn: string };

/**
 * Whether a variant on sale can be bought now: a physical one needs stock, a license-key one an
 * unused key; a file can be sold any number of times.
 */
export function canBuy(product: Sellable, variant: Stocked): boolean {
  if (product.type === 'physical') return variant.stockPool.stock > 0;
  if (product.digitalDelivery === 'license_key') return product._count.licenseKeys > 0;
  return true;
}

/** The Indonesian or the English one of a pair of columns. */
function inLocale<T>(locale: Locale, id: T, en: T): T {
  return locale === 'id' ? id : en;
}

function amountOrNull(amount: bigint | null): number | null {
  return amount === null ? null : toApiAmount(amount);
}

/** Price range over the variants on sale, the cheapest one's compare-at price, sold out or not. */
function priceSummary(product: Sellable, variants: SaleVariant[]) {
  // The first of the cheapest, so a tie goes to the variant listed first.
  const cheapest = variants.reduce<SaleVariant | undefined>(
    (low, variant) => (low && low.price <= variant.price ? low : variant),
    undefined,
  );
  const prices = variants.map((variant) => toApiAmount(variant.price));
  return {
    price: cheapest ? toApiAmount(cheapest.price) : 0,
    priceMax: prices.length > 0 ? Math.max(...prices) : 0,
    compareAtPrice: cheapest ? amountOrNull(cheapest.compareAtPrice) : null,
    soldOut: !variants.some((variant) => canBuy(product, variant)),
  };
}

function toStoreImage(image: StoreImage, locale: Locale, name: string) {
  return { url: image.url, alt: inLocale(locale, image.altId, image.altEn) || name };
}

/** A store list row in one language: price range over the variants on sale, sold-out flag. */
export function toPublicProductListItem(row: StoreListRow, locale: Locale): PublicProductListItem {
  const name = inLocale(locale, row.nameId, row.nameEn);
  const [image] = row.images;
  return {
    id: row.id,
    type: row.type,
    slug: inLocale(locale, row.slugId, row.slugEn),
    name,
    categoryId: row.categoryId,
    image: image ? toStoreImage(image, locale, name) : null,
    ...priceSummary(row, row.variants),
  };
}

// Object.hasOwn: option keys come from the admin, and `values[key]` alone would find inherited ones.
function hasValue(values: OptionValues, key: string, value: string): boolean {
  return Object.hasOwn(values, key) && values[key] === value;
}

/** Options in one language, keeping only the values some variant on sale has. */
function toStoreOptions(
  options: ProductOption[],
  variants: { optionValues: OptionValues }[],
  locale: Locale,
) {
  return options.map((option) => ({
    key: option.key,
    name: option.name[locale],
    values: option.values
      .filter((value) =>
        variants.some((variant) => hasValue(variant.optionValues, option.key, value.key)),
      )
      .map((value) => ({ key: value.key, label: value.label[locale] })),
  }));
}

/** A product page in one language, with both slugs for links to the other language. */
export function toPublicProduct(row: StoreProductRow, locale: Locale): PublicProductResponse {
  const name = inLocale(locale, row.nameId, row.nameEn);
  const variants = row.variants.map((variant) => ({
    ...variant,
    optionValues: variant.optionValues as OptionValues,
  }));
  return {
    id: row.id,
    type: row.type,
    digitalDelivery: row.digitalDelivery,
    categoryId: row.categoryId,
    slug: inLocale(locale, row.slugId, row.slugEn),
    slugs: { id: row.slugId, en: row.slugEn },
    name,
    description: inLocale(locale, row.descriptionId, row.descriptionEn),
    seo: {
      title: inLocale(locale, row.seoTitleId, row.seoTitleEn),
      description: inLocale(locale, row.seoDescriptionId, row.seoDescriptionEn),
    },
    images: row.images.map((image) => ({
      ...toStoreImage(image, locale, name),
      option: imageOption(image),
    })),
    options: toStoreOptions(row.options as ProductOption[], variants, locale),
    variants: variants.map((variant) => ({
      id: variant.id,
      optionValues: variant.optionValues,
      price: toApiAmount(variant.price),
      compareAtPrice: amountOrNull(variant.compareAtPrice),
      soldOut: !canBuy(row, variant),
    })),
    ...priceSummary(row, variants),
  };
}
