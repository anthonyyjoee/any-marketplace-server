import type { PageMeta } from '@/lib/pagination';
import { toPageMeta, toSkipTake } from '@/lib/pagination';
import { categoryTreeIds } from '@/modules/categories/categories.service';

import { findStorePage } from './products.public.repository';
import type { StoreListRow } from './products.public.repository';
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
