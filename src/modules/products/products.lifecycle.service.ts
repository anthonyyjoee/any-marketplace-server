import { AppError } from '@/lib/errors/app-error';
import { productTags, revalidateStore } from '@/lib/revalidate';
import { SLUG_MAX_LENGTH } from '@/lib/slug';

import { PRODUCT_NAME_MAX_LENGTH, SKU_MAX_LENGTH } from './products.constants';
import {
  archiveProductsById,
  findProductStatuses,
  findProductWithSlug,
  insertProduct,
  updateProductById,
} from './products.repository';
import type { NewVariant, ProductDetail } from './products.repository';
import { withUniqueGuard } from './products.rules';
import { getProduct } from './products.service';
import type { OptionValues, ProductOption } from './products.variants';
import { withFreeSkus } from './products.variants.service';

/** Tries before giving up on a free slug for a copy; only a store full of copies gets near it. */
const MAX_SLUG_TRIES = 50;

/** Hides a product from the store; setting its status to draft or active brings it back. */
export async function archiveProduct(id: string): Promise<ProductDetail> {
  await getProduct(id);
  const archived = await updateProductById(id, { status: 'archived' });
  void revalidateStore(productTags(id));
  return archived;
}

export type BulkArchiveResult = {
  id: string;
  result: 'archived' | 'already_archived' | 'not_found';
};

/**
 * Archives several products at once (ADM-3), each on its own: one missing or already archived
 * doesn't stop the rest. Returns a result per id, in the order given.
 */
export async function archiveProducts(ids: string[]): Promise<BulkArchiveResult[]> {
  const statuses = await findProductStatuses(ids);
  const toArchive = ids.filter((id) => {
    const status = statuses.get(id);
    return status !== undefined && status !== 'archived';
  });
  if (toArchive.length > 0) {
    await archiveProductsById(toArchive);
    void revalidateStore(['products', ...toArchive.map((id) => `product:${id}`)]);
  }
  return ids.map((id) => {
    const status = statuses.get(id);
    if (status === undefined) return { id, result: 'not_found' };
    return { id, result: status === 'archived' ? 'already_archived' : 'archived' };
  });
}

/** `text` + `suffix`, shortening `text` so the whole fits in `maxLength`. */
function withSuffix(text: string, suffix: string, maxLength: number): string {
  return `${text.slice(0, maxLength - suffix.length).replace(/[-\s]+$/, '')}${suffix}`;
}

/** Slugs for a copy: `-salinan` and `-copy`, then `-salinan-2` and `-copy-2`… until both are free. */
async function copySlugs(original: ProductDetail): Promise<{ id: string; en: string }> {
  for (let attempt = 1; attempt <= MAX_SLUG_TRIES; attempt += 1) {
    const number = attempt === 1 ? '' : `-${attempt}`;
    const slug = {
      id: withSuffix(original.slugId, `-salinan${number}`, SLUG_MAX_LENGTH),
      en: withSuffix(original.slugEn, `-copy${number}`, SLUG_MAX_LENGTH),
    };
    if (!(await findProductWithSlug(slug))) return slug;
  }
  throw new AppError('SLUG_TAKEN', 409, 'Every slug tried for the copy is taken');
}

/** Copies of the variants with `-COPY` SKUs (numbered past any in use) and no stock. */
function copyVariants(original: ProductDetail): Promise<NewVariant[]> {
  return withFreeSkus(
    original.variants.map((variant) => ({
      sku: withSuffix(variant.sku.toUpperCase(), '-COPY', SKU_MAX_LENGTH),
      optionValues: variant.optionValues as OptionValues,
      sort: variant.sort,
      price: variant.price,
      compareAtPrice: variant.compareAtPrice,
      // The copy is a new product: counting the same units twice would oversell them.
      stock: 0,
      // Variants sharing a pool in the original share one in the copy.
      pool: variant.stockPoolId,
      weightG: variant.weightG,
      lengthCm: variant.lengthCm,
      widthCm: variant.widthCm,
      heightCm: variant.heightCm,
      isActive: variant.isActive,
    })),
  );
}

/**
 * Creates a draft copy of a product with its options, variants and images. Files and license keys
 * stay with the original: each file and key belongs to one product.
 */
export async function duplicateProduct(id: string): Promise<ProductDetail> {
  const original = await getProduct(id);
  const [slug, variants] = await Promise.all([copySlugs(original), copyVariants(original)]);
  const images = original.images.map(({ url, altId, altEn, optionKey, optionValue, sort }) => ({
    url,
    altId,
    altEn,
    optionKey,
    optionValue,
    sort,
  }));

  // Another product took the slug or a SKU after the check; duplicating again picks the next one.
  const errors = {
    products_slug_id_key: () => new AppError('SLUG_TAKEN', 409, 'The copy’s slug was just taken'),
    products_slug_en_key: () => new AppError('SLUG_TAKEN', 409, 'The copy’s slug was just taken'),
    product_variants_sku_key: () => new AppError('SKU_TAKEN', 409, 'A copied SKU was just taken'),
  };
  return withUniqueGuard(errors, () =>
    insertProduct(
      {
        type: original.type,
        digitalDelivery: original.digitalDelivery,
        categoryId: original.categoryId,
        status: 'draft',
        nameId: withSuffix(original.nameId, ' (salinan)', PRODUCT_NAME_MAX_LENGTH),
        nameEn: withSuffix(original.nameEn, ' (copy)', PRODUCT_NAME_MAX_LENGTH),
        slugId: slug.id,
        slugEn: slug.en,
        descriptionId: original.descriptionId,
        descriptionEn: original.descriptionEn,
        seoTitleId: original.seoTitleId,
        seoTitleEn: original.seoTitleEn,
        seoDescriptionId: original.seoDescriptionId,
        seoDescriptionEn: original.seoDescriptionEn,
        options: original.options as ProductOption[],
        images: { create: images },
      },
      variants,
    ),
  );
}
