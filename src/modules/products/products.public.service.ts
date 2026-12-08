import { AppError } from '@/lib/errors/app-error';
import type { Locale } from '@/lib/localized';
import type { PageMeta } from '@/lib/pagination';
import { toPageMeta, toSkipTake } from '@/lib/pagination';
import { categoryTreeIds } from '@/modules/categories/categories.service';

import { findStorePage, findStoreProduct } from './products.public.repository';
import type { StoreListRow, StoreProductRow } from './products.public.repository';
import type { PublicProductsQuery } from './products.public.schemas';

/** A page of the store's products: active, with a variant on sale, filtered and sorted. */
export async function listStoreProducts(
  query: PublicProductsQuery,
): Promise<{ rows: StoreListRow[]; meta: PageMeta }> {
  const categoryIds = query.categoryId ? await categoryTreeIds(query.categoryId) : undefined;
  const { rows, total } = await findStorePage(
    { categoryIds, q: query.q, ids: query.ids?.split(',') },
    query.sort,
    toSkipTake(query),
  );
  return { rows, meta: toPageMeta(query, total) };
}

/** A product page by its slug in either language: active, with a variant on sale, as in the list. */
export async function getStoreProduct(slug: string, locale: Locale): Promise<StoreProductRow> {
  const product = await findStoreProduct(slug, locale);
  if (!product || product.variants.length === 0) {
    throw new AppError('NOT_FOUND', 404, 'Product not found');
  }
  return product;
}
