import type { Category } from '@/generated/prisma/client';
import type { Locale } from '@/lib/localized';

import type { CategoryWithCounts } from './categories.repository';
import type { AdminCategoryResponse, PublicCategoryResponse } from './categories.schemas';

/** The admin shape of a category: both languages, with counts. */
export function toAdminCategory(category: CategoryWithCounts): AdminCategoryResponse {
  return {
    id: category.id,
    parentId: category.parentId,
    name: { id: category.nameId, en: category.nameEn },
    slug: { id: category.slugId, en: category.slugEn },
    sort: category.sort,
    productCount: category._count.products,
    childCount: category._count.children,
    createdAt: category.createdAt.toISOString(),
    updatedAt: category.updatedAt.toISOString(),
  };
}

/** The storefront shape of a category: name and slug in one language. */
export function toPublicCategory(category: Category, locale: Locale): PublicCategoryResponse {
  return {
    id: category.id,
    parentId: category.parentId,
    name: locale === 'id' ? category.nameId : category.nameEn,
    slug: locale === 'id' ? category.slugId : category.slugEn,
    sort: category.sort,
  };
}
