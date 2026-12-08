import { uniqueViolationIndex } from '@/lib/db-errors';
import { AppError } from '@/lib/errors/app-error';
import { fromApiAmount } from '@/lib/money';
import { toPageMeta, toSkipTake } from '@/lib/pagination';
import type { PageMeta } from '@/lib/pagination';

import {
  categoryExists,
  findProductById,
  findProductPage,
  findProductWithSlug,
  insertProduct,
  isSkuUsed,
  updateProductById,
} from './products.repository';
import type { ProductDetail, ProductListRow } from './products.repository';
import { invalid, skuTaken, slugTaken, variantProblems } from './products.rules';
import type {
  CreateProductInput,
  ListProductsQuery,
  UpdateProductInput,
  VariantInput,
} from './products.schemas';

/** The unique indexes a write can hit, and the error each one means for the admin. */
const UNIQUE_INDEX_ERRORS: Record<string, () => AppError> = {
  products_slug_id_key: () => slugTaken(['body.slug.id']),
  products_slug_en_key: () => slugTaken(['body.slug.en']),
  product_variants_sku_key: () => skuTaken('body.variant.sku'),
};

/**
 * Runs a write, turning a unique violation into SLUG_TAKEN or SKU_TAKEN: the checks before it
 * can't see a product saved with the same slug or SKU at the same moment.
 */
async function withUniqueGuard<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (error) {
    const toError = UNIQUE_INDEX_ERRORS[uniqueViolationIndex(error) ?? ''];
    if (toError) throw toError();
    throw error;
  }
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

/**
 * Creates a product with its first variant. Digital products need a delivery method and physical
 * ones a weight; slugs and the SKU must be unused.
 */
export async function createProduct(input: CreateProductInput): Promise<ProductDetail> {
  if (input.type === 'digital' && !input.digitalDelivery) {
    throw invalid('body.digitalDelivery', 'Choose how the digital product is delivered');
  }
  if (input.type === 'physical' && input.digitalDelivery) {
    throw invalid('body.digitalDelivery', 'Only digital products have a delivery method');
  }
  const [problem] = variantProblems(input.type, input.variant, 'body.variant');
  if (problem) throw invalid(problem.path, problem.message);
  await assertCategoryExists(input.categoryId);
  await assertSlugsFree(input.slug);
  if (await isSkuUsed(input.variant.sku)) throw skuTaken('body.variant.sku');

  return withUniqueGuard(() =>
    insertProduct({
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
      variants: { create: { ...variantData(input.type, input.variant), sort: 0 } },
    }),
  );
}

/** Changes the given fields. The type never changes; only digital products have a delivery. */
export async function updateProduct(id: string, input: UpdateProductInput): Promise<ProductDetail> {
  const product = await getProduct(id);
  if (input.digitalDelivery && product.type !== 'digital') {
    throw invalid('body.digitalDelivery', 'Only digital products have a delivery method');
  }
  await assertCategoryExists(input.categoryId);
  if (input.slug) await assertSlugsFree(input.slug, id);

  return withUniqueGuard(() =>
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
}
