import { AppError } from '@/lib/errors/app-error';
import { fromApiAmount } from '@/lib/money';
import { toPageMeta, toSkipTake } from '@/lib/pagination';
import type { PageMeta } from '@/lib/pagination';
import { productTags, revalidateStore } from '@/lib/revalidate';

import {
  categoryExists,
  findProductById,
  findProductPage,
  findProductWithSlug,
  findUsedSkus,
  insertProduct,
  updateProductById,
} from './products.repository';
import type { ProductDetail, ProductListRow } from './products.repository';
import { invalid, skuTaken, slugTaken, variantProblems, withUniqueGuard } from './products.rules';
import type { UniqueIndexErrors } from './products.rules';
import type {
  CreateProductInput,
  ListProductsQuery,
  UpdateProductInput,
  VariantInput,
} from './products.schemas';
import { matchCombinations, stockKey } from './products.variants';
import type { OptionValues } from './products.variants';

/** The unique indexes a product write can hit. */
function uniqueErrors(skuPath: string): UniqueIndexErrors {
  return {
    products_slug_id_key: () => slugTaken(['body.slug.id']),
    products_slug_en_key: () => slugTaken(['body.slug.en']),
    product_variants_sku_key: () => skuTaken(skuPath),
  };
}

export async function listProducts(
  query: ListProductsQuery,
): Promise<{ rows: ProductListRow[]; meta: PageMeta }> {
  const { rows, total } = await findProductPage(query, query.sort, toSkipTake(query));
  return { rows, meta: toPageMeta(query, total) };
}

/** Throws NOT_FOUND when there is no such product. */
export async function getProduct(id: string): Promise<ProductDetail> {
  const product = await findProductById(id);
  if (!product) throw new AppError('NOT_FOUND', 404, 'Product not found');
  return product;
}

/** Throws SLUG_TAKEN, naming each language whose slug another product already uses. */
async function assertSlugsFree(slug: { id?: string; en?: string }, excludeId?: string) {
  const other = await findProductWithSlug(slug, excludeId);
  if (!other) return;
  throw slugTaken([
    ...(slug.id && other.slugId === slug.id ? ['body.slug.id'] : []),
    ...(slug.en && other.slugEn === slug.en ? ['body.slug.en'] : []),
  ]);
}

async function assertCategoryExists(categoryId: string | null | undefined): Promise<void> {
  if (categoryId && !(await categoryExists(categoryId))) {
    throw invalid('body.categoryId', 'Category not found');
  }
}

export type VariantData = {
  sku: string;
  price: bigint;
  compareAtPrice: bigint | null;
  stock: number;
  weightG: number | null;
  lengthCm: number | null;
  widthCm: number | null;
  heightCm: number | null;
};

/** Variant columns; a digital product has no weight or size. */
export function variantData(type: 'physical' | 'digital', variant: VariantInput): VariantData {
  const isPhysical = type === 'physical';
  return {
    sku: variant.sku,
    price: fromApiAmount(variant.price),
    compareAtPrice: variant.compareAtPrice === null ? null : fromApiAmount(variant.compareAtPrice),
    stock: variant.stock,
    weightG: isPhysical ? variant.weightG : null,
    lengthCm: isPhysical ? variant.lengthCm : null,
    widthCm: isPhysical ? variant.widthCm : null,
    heightCm: isPhysical ? variant.heightCm : null,
  };
}

type RequestedVariant = {
  variant: VariantInput;
  optionValues: OptionValues;
  sort: number;
  isActive: boolean;
  /** Its position in the request, and its path there for errors. */
  index: number;
  path: string;
};

/** The variants to create, in combination order: `variant` alone, or one per combination. */
function requestedVariants(input: CreateProductInput): RequestedVariant[] {
  if (input.options.length === 0) {
    if (!input.variant) throw invalid('body.variant', 'Required for a product without options');
    const { variant } = input;
    return [{ variant, optionValues: {}, sort: 0, isActive: true, index: 0, path: 'body.variant' }];
  }
  const matched = matchCombinations(input.options, input.variants ?? []);
  if ('issue' in matched) throw invalid(matched.issue.path, matched.issue.message);
  return matched.variants.map(({ variant, index, sort }) => ({
    variant,
    optionValues: variant.optionValues,
    sort,
    isActive: variant.isActive,
    index,
    path: `body.variants.${index}`,
  }));
}

/** SKU_TAKEN when two of the new variants share a SKU, or another variant already has one. */
async function assertSkusFree(variants: RequestedVariant[]): Promise<void> {
  const seen = new Set<string>();
  // In request order, so the error names the second of two variants sharing a SKU.
  const inRequestOrder = [...variants].sort((a, b) => a.index - b.index);
  for (const { variant, path } of inRequestOrder) {
    const sku = variant.sku.toUpperCase();
    if (seen.has(sku)) throw skuTaken(`${path}.sku`);
    seen.add(sku);
  }
  const used = await findUsedSkus([...seen]);
  const taken = variants.find(({ variant }) => used.has(variant.sku.toUpperCase()));
  if (taken) throw skuTaken(`${taken.path}.sku`);
}

/**
 * VALIDATION_ERROR when two variants of a physical product that draw from one stock pool (they
 * differ only in options that don't split stock) are given different stock.
 */
function assertSharedStockAgrees(input: CreateProductInput, variants: RequestedVariant[]): void {
  if (input.type !== 'physical') return;
  const stocks = new Map<string, number>();
  for (const { variant, optionValues, path } of [...variants].sort((a, b) => a.index - b.index)) {
    const key = stockKey(input.options, optionValues);
    const stock = stocks.get(key);
    if (stock !== undefined && stock !== variant.stock) {
      throw invalid(`${path}.stock`, 'Variants that share stock need the same stock');
    }
    stocks.set(key, variant.stock);
  }
}

/**
 * Creates a product with its variant, or with its options and one variant per combination.
 * Digital products need a delivery method and physical ones a weight; slugs and SKUs must be
 * unused.
 */
export async function createProduct(input: CreateProductInput): Promise<ProductDetail> {
  if (input.type === 'digital' && !input.digitalDelivery) {
    throw invalid('body.digitalDelivery', 'Choose how the digital product is delivered');
  }
  if (input.type === 'physical' && input.digitalDelivery) {
    throw invalid('body.digitalDelivery', 'Only digital products have a delivery method');
  }
  const variants = requestedVariants(input);
  for (const { variant, path } of variants) {
    const [problem] = variantProblems(input.type, variant, path);
    if (problem) throw invalid(problem.path, problem.message);
  }
  assertSharedStockAgrees(input, variants);
  await assertCategoryExists(input.categoryId);
  await assertSlugsFree(input.slug);
  await assertSkusFree(variants);

  const skuPath = input.options.length === 0 ? 'body.variant.sku' : 'body.variants';
  const product = await withUniqueGuard(uniqueErrors(skuPath), () =>
    insertProduct(
      {
        type: input.type,
        digitalDelivery: input.digitalDelivery,
        categoryId: input.categoryId,
        status: input.status,
        nameId: input.name.id,
        nameEn: input.name.en,
        slugId: input.slug.id,
        slugEn: input.slug.en,
        descriptionId: input.description.id,
        descriptionEn: input.description.en,
        seoTitleId: input.seo.title.id,
        seoTitleEn: input.seo.title.en,
        seoDescriptionId: input.seo.description.id,
        seoDescriptionEn: input.seo.description.en,
        options: input.options,
      },
      variants.map(({ variant, optionValues, sort, isActive }) => ({
        ...variantData(input.type, variant),
        optionValues,
        sort,
        isActive,
        pool: stockKey(input.options, optionValues),
      })),
    ),
  );
  void revalidateStore(productTags(product.id));
  return product;
}

/** Changes the given fields. The type never changes; only digital products have a delivery. */
export async function updateProduct(id: string, input: UpdateProductInput): Promise<ProductDetail> {
  const product = await getProduct(id);
  if (input.digitalDelivery && product.type !== 'digital') {
    throw invalid('body.digitalDelivery', 'Only digital products have a delivery method');
  }
  await assertCategoryExists(input.categoryId);
  if (input.slug) await assertSlugsFree(input.slug, id);

  const updated = await withUniqueGuard(uniqueErrors('body'), () =>
    updateProductById(id, {
      ...(input.digitalDelivery && { digitalDelivery: input.digitalDelivery }),
      ...(input.categoryId !== undefined && { categoryId: input.categoryId }),
      ...(input.status && { status: input.status }),
      ...(input.name && { nameId: input.name.id, nameEn: input.name.en }),
      ...(input.slug && { slugId: input.slug.id, slugEn: input.slug.en }),
      ...(input.description && {
        descriptionId: input.description.id,
        descriptionEn: input.description.en,
      }),
      ...(input.seo && {
        seoTitleId: input.seo.title.id,
        seoTitleEn: input.seo.title.en,
        seoDescriptionId: input.seo.description.id,
        seoDescriptionEn: input.seo.description.en,
      }),
    }),
  );
  void revalidateStore(productTags(id));
  return updated;
}
