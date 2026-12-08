import type { CategoryWithCounts } from './categories.repository';
import type { AdminCategoryResponse } from './categories.schemas';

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
