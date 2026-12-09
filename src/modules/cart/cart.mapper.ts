import type { Locale } from '@/lib/localized';
import { toApiAmount } from '@/lib/money';
import type { OptionValues, ProductOption } from '@/modules/products/products.variants';

import { MAX_LINE_QUANTITY } from './cart.constants';
import type { LineIssue } from './cart.constants';
import type { CartLineRow, CartWithLines } from './cart.repository';
import type { CartLine, CartResponse } from './cart.schemas';

type LineVariant = CartLineRow['variant'];

/** The Indonesian or the English one of a pair of columns. */
const inLocale = <T>(locale: Locale, id: T, en: T): T => (locale === 'id' ? id : en);

/**
 * How many of a variant one line can hold now: what's in stock for a physical one, unused keys
 * for a license-key one, and up to the line limit for a file. Zero when it isn't on sale.
 */
export function maxQuantity(variant: LineVariant): number {
  const { product } = variant;
  if (product.status !== 'active' || !variant.isActive) return 0;
  if (product.type === 'physical') return Math.min(variant.stockPool.stock, MAX_LINE_QUANTITY);
  if (product.digitalDelivery === 'license_key') {
    return Math.min(product._count.licenseKeys, MAX_LINE_QUANTITY);
  }
  return MAX_LINE_QUANTITY;
}

/** Why a line can't be bought as it is, or null when it can. */
export function lineIssue(variant: LineVariant, quantity: number): LineIssue | null {
  if (variant.product.status !== 'active' || !variant.isActive) return 'unavailable';
  const max = maxQuantity(variant);
  if (max === 0) return 'soldOut';
  return quantity > max ? 'exceedsStock' : null;
}

/** The chosen value of each option, in the product's option order, e.g. Size: 250 g. */
function chosenOptions(variant: LineVariant, locale: Locale) {
  const options = variant.product.options as ProductOption[];
  const chosen = variant.optionValues as OptionValues;
  return options.flatMap((option) => {
    const value = option.values.find(({ key }) => key === chosen[option.key]);
    return value ? [{ name: option.name[locale], value: value.label[locale] }] : [];
  });
}

function toCartLine(row: CartLineRow, locale: Locale): CartLine {
  const { variant } = row;
  const { product } = variant;
  const name = inLocale(locale, product.nameId, product.nameEn);
  const [image] = product.images;
  const price = toApiAmount(variant.price);
  return {
    id: row.id,
    variantId: variant.id,
    productId: product.id,
    type: product.type,
    slug: inLocale(locale, product.slugId, product.slugEn),
    name,
    options: chosenOptions(variant, locale),
    sku: variant.sku,
    image: image
      ? { url: image.url, alt: inLocale(locale, image.altId, image.altEn) || name }
      : null,
    price,
    compareAtPrice: variant.compareAtPrice === null ? null : toApiAmount(variant.compareAtPrice),
    weightG: product.type === 'physical' ? variant.weightG : null,
    quantity: row.quantity,
    maxQuantity: maxQuantity(variant),
    lineTotal: price * row.quantity,
    issue: lineIssue(variant, row.quantity),
  };
}

const EMPTY_CART: CartResponse = {
  items: [],
  itemCount: 0,
  subtotal: 0,
  weightG: 0,
  hasPhysical: false,
  canCheckout: false,
};

/**
 * The cart in one language, with prices as they are now (never as they were when added). The
 * subtotal and weight count only lines that can be bought; checkout needs every line to be.
 */
export function toCartResponse(cart: CartWithLines | null, locale: Locale): CartResponse {
  if (!cart || cart.items.length === 0) return EMPTY_CART;
  const items = cart.items.map((row) => toCartLine(row, locale));
  const buyable = items.filter((line) => line.issue === null);
  return {
    items,
    itemCount: items.reduce((count, line) => count + line.quantity, 0),
    subtotal: buyable.reduce((sum, line) => sum + line.lineTotal, 0),
    weightG: buyable.reduce((sum, line) => sum + (line.weightG ?? 0) * line.quantity, 0),
    hasPhysical: items.some((line) => line.type === 'physical'),
    canCheckout: buyable.length === items.length,
  };
}
