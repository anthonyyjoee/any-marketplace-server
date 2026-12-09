import { AppError } from '@/lib/errors/app-error';
import { productTags, revalidateStore } from '@/lib/revalidate';

import { SKU_MAX_LENGTH } from './products.constants';
import {
  findUsedSkus,
  isSkuUsed,
  saveOptionsChange,
  updateVariantById,
} from './products.repository';
import type { NewVariant, ProductDetail } from './products.repository';
import { findVariant, skuTaken, withUniqueGuard } from './products.rules';
import { getProduct } from './products.service';
import {
  closestVariant,
  combinations,
  hasOptionValue,
  numberedSku,
  planPools,
  planVariants,
  stockKey,
  variantSku,
} from './products.variants';
import type { OptionValues } from './products.variants';
import type { SetOptionsInput, UpdateVariantInput } from './products.variants.schemas';

type Variant = ProductDetail['variants'][number];

/** The variants with their SKUs numbered (`-2`, `-3`…) past any in use, ignoring case. */
export async function withFreeSkus(variants: NewVariant[]): Promise<NewVariant[]> {
  const done: NewVariant[] = [];
  const claimed = new Set<string>();
  let pending = variants.map((variant) => ({ variant, attempt: 1, sku: variant.sku }));
  while (pending.length > 0) {
    const used = await findUsedSkus(pending.map(({ sku }) => sku));
    const retry: typeof pending = [];
    for (const item of pending) {
      if (used.has(item.sku) || claimed.has(item.sku)) {
        const attempt = item.attempt + 1;
        retry.push({
          ...item,
          attempt,
          sku: numberedSku(item.variant.sku, attempt, SKU_MAX_LENGTH),
        });
      } else {
        claimed.add(item.sku);
        done.push({ ...item.variant, sku: item.sku });
      }
    }
    pending = retry;
  }
  return done;
}

/** A new variant copies price, weight and size from `source`; its pool comes with the change. */
function newVariant(
  source: Variant,
  combo: { sku: string; optionValues: OptionValues; sort: number; pool: string },
): NewVariant {
  return {
    ...combo,
    price: source.price,
    compareAtPrice: source.compareAtPrice,
    stock: 0,
    weightG: source.weightG,
    lengthCm: source.lengthCm,
    widthCm: source.widthCm,
    heightCm: source.heightCm,
  };
}

/**
 * Replaces a product's options and reconciles its variants with every combination: variants that
 * still fit keep their SKU, price and stock; new combinations copy the closest variant; variants
 * whose combination is gone are deleted, or switched off when an order refers to them. Stock
 * pools follow the options that split stock (see `planPools`).
 */
export async function setProductOptions(
  id: string,
  input: SetOptionsInput,
): Promise<ProductDetail> {
  const product = await getProduct(id);
  // Variants on sale are matched first, so a switched-off one isn't preferred over them.
  const existing = product.variants
    .map((variant) => ({ ...variant, optionValues: variant.optionValues as OptionValues }))
    .sort((a, b) => Number(b.isActive) - Number(a.isActive));
  const [first] = existing;
  if (!first) throw new AppError('INTERNAL_ERROR', 500, 'Product has no variants');

  const plan = planVariants(existing, combinations(input.options));
  const keyOf = (optionValues: OptionValues) => stockKey(input.options, optionValues);
  const pools = planPools(
    [
      ...plan.keep.map(({ variant, optionValues, sort }) => ({
        sort,
        key: keyOf(optionValues),
        stockPoolId: variant.stockPoolId,
      })),
      ...plan.create.map(({ optionValues, sort }) => ({
        sort,
        key: keyOf(optionValues),
        stockPoolId: null,
      })),
    ].sort((a, b) => a.sort - b.sort),
  );
  const create = await withFreeSkus(
    plan.create.map(({ optionValues, sort }) =>
      newVariant(closestVariant(optionValues, plan.keep) ?? first, {
        sku: variantSku(product.slugEn, optionValues, SKU_MAX_LENGTH),
        optionValues,
        sort,
        pool: keyOf(optionValues),
      }),
    ),
  );
  const keep = plan.keep.map(({ variant, optionValues, sort }) => ({
    id: variant.id,
    optionValues,
    sort,
    pool: keyOf(optionValues),
  }));
  const remove = plan.remove.map((variant) => variant.id);
  const unlinkImages = product.images
    .filter(
      ({ optionKey, optionValue }) =>
        optionKey !== null &&
        optionValue !== null &&
        !hasOptionValue(input.options, optionKey, optionValue),
    )
    .map((image) => image.id);

  // Another variant took a generated SKU after the check; sending the options again renumbers it.
  const errors = { product_variants_sku_key: () => skuTaken('body.options') };
  const saved = await withUniqueGuard(errors, () =>
    saveOptionsChange(id, { options: input.options, keep, create, remove, pools, unlinkImages }),
  );
  void revalidateStore(productTags(id));
  return saved;
}

/**
 * Edits a variant's SKU, weight, size or switch. Price and stock change through their own
 * endpoints, which keep an audit log. Digital products have no weight or size.
 */
export async function updateVariant(
  productId: string,
  variantId: string,
  input: UpdateVariantInput,
): Promise<ProductDetail> {
  const product = await getProduct(productId);
  findVariant(product, variantId);
  if (input.sku && (await isSkuUsed(input.sku, variantId))) throw skuTaken('body.sku');

  const { weightG, lengthCm, widthCm, heightCm, ...rest } = input;
  const errors = { product_variants_sku_key: () => skuTaken('body.sku') };
  const updated = await withUniqueGuard(errors, () =>
    updateVariantById(productId, variantId, {
      ...rest,
      // Digital products ship nothing, so their weight and size stay empty.
      ...(product.type === 'physical' && { weightG, lengthCm, widthCm, heightCm }),
    }),
  );
  void revalidateStore(productTags(productId));
  return updated;
}
