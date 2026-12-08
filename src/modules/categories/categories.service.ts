import type { Category } from '@/generated/prisma/client';
import { isUniqueViolation } from '@/lib/db-errors';
import { AppError } from '@/lib/errors/app-error';
import type { Localized } from '@/lib/localized';
import { CATEGORY_TAGS, revalidateStore } from '@/lib/revalidate';
import type { ValidationIssue } from '@/lib/validate';

import {
  deleteCategoryById,
  findCategories,
  findCategoryById,
  findCategoryWithSlug,
  findPublicCategories,
  findSiblingIds,
  findSubtreeIds,
  insertCategory,
  maxSiblingSort,
  setSortOrder,
  updateCategoryById,
} from './categories.repository';
import type { CategoryWithCounts } from './categories.repository';
import type {
  CreateCategoryInput,
  ReorderCategoriesInput,
  UpdateCategoryInput,
} from './categories.schemas';

function invalid(path: string, message: string): AppError {
  const issue: ValidationIssue = { path, message };
  return new AppError('VALIDATION_ERROR', 400, message, [issue]);
}

export function listCategories(): Promise<CategoryWithCounts[]> {
  return findCategories();
}

/** Every category for the storefront, ordered by position. */
export function listPublicCategories(): Promise<Category[]> {
  return findPublicCategories();
}

/** Throws NOT_FOUND when there is no such category. */
export async function getCategory(id: string): Promise<CategoryWithCounts> {
  const category = await findCategoryById(id);
  if (!category) throw new AppError('NOT_FOUND', 404, 'Category not found');
  return category;
}

/**
 * Runs a write, turning a unique-slug violation into SLUG_TAKEN: the check before it can't see a
 * category saved with the same slug at the same moment.
 */
async function withSlugGuard<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new AppError('SLUG_TAKEN', 409, 'Another category uses this slug');
    }
    throw error;
  }
}

/** Throws SLUG_TAKEN, naming each language whose slug another category already uses. */
async function assertSlugsFree(slug: Partial<Localized>, excludeId?: string): Promise<void> {
  const other = await findCategoryWithSlug(slug, excludeId);
  if (!other) return;
  const taken = [
    ...(slug.id && other.slugId === slug.id ? ['body.slug.id'] : []),
    ...(slug.en && other.slugEn === slug.en ? ['body.slug.en'] : []),
  ];
  throw new AppError(
    'SLUG_TAKEN',
    409,
    'Another category uses this slug',
    taken.map((path) => ({ path, message: 'Already used by another category' })),
  );
}

/**
 * Subcategories go one level deep: the parent must be a top-level category, never the category
 * itself, and a category that has subcategories can't become one.
 */
async function assertValidParent(parentId: string, category?: CategoryWithCounts): Promise<void> {
  if (category?.id === parentId)
    throw invalid('body.parentId', 'A category cannot be its own parent');
  if (category && category._count.children > 0) {
    throw invalid('body.parentId', 'A category with subcategories cannot become a subcategory');
  }
  const parent = await findCategoryById(parentId);
  if (!parent) throw invalid('body.parentId', 'Parent category not found');
  if (parent.parentId) throw invalid('body.parentId', 'Subcategories cannot have subcategories');
}

/** Adds a category at the end of its parent's list. */
export async function createCategory(input: CreateCategoryInput): Promise<CategoryWithCounts> {
  await assertSlugsFree(input.slug);
  if (input.parentId) await assertValidParent(input.parentId);
  const sort = (await maxSiblingSort(input.parentId)) + 1;
  const created = await withSlugGuard(() =>
    insertCategory({
      parentId: input.parentId,
      nameId: input.name.id,
      nameEn: input.name.en,
      slugId: input.slug.id,
      slugEn: input.slug.en,
      sort,
    }),
  );
  void revalidateStore(CATEGORY_TAGS);
  return created;
}

/** Changes the given fields; moving to another parent puts the category at the end there. */
export async function updateCategory(
  id: string,
  input: UpdateCategoryInput,
): Promise<CategoryWithCounts> {
  const category = await getCategory(id);
  if (input.slug) await assertSlugsFree(input.slug, id);
  const isMoving = input.parentId !== undefined && input.parentId !== category.parentId;
  if (isMoving && input.parentId) await assertValidParent(input.parentId, category);

  const position = isMoving && { sort: (await maxSiblingSort(input.parentId ?? null)) + 1 };
  const updated = await withSlugGuard(() =>
    updateCategoryById(id, {
      ...(input.name && { nameId: input.name.id, nameEn: input.name.en }),
      ...(input.slug && { slugId: input.slug.id, slugEn: input.slug.en }),
      ...(isMoving && { parentId: input.parentId, ...position }),
    }),
  );
  void revalidateStore(CATEGORY_TAGS);
  return updated;
}

/** Deletes an empty category; throws CATEGORY_IN_USE while it has products or subcategories. */
export async function deleteCategory(id: string): Promise<void> {
  const category = await getCategory(id);
  const { products, children } = category._count;
  if (products > 0 || children > 0) {
    throw new AppError(
      'CATEGORY_IN_USE',
      409,
      'Move or delete its products and subcategories first',
      {
        productCount: products,
        childCount: children,
      },
    );
  }
  await deleteCategoryById(id);
  void revalidateStore(CATEGORY_TAGS);
}

/** Sets the order of one parent's categories; `ids` must list exactly those categories. */
export async function reorderCategories(
  input: ReorderCategoriesInput,
): Promise<CategoryWithCounts[]> {
  const siblings = new Set(await findSiblingIds(input.parentId));
  const requested = new Set(input.ids);
  const isSameSet =
    requested.size === input.ids.length &&
    requested.size === siblings.size &&
    input.ids.every((id) => siblings.has(id));
  if (!isSameSet) {
    throw invalid('body.ids', 'List every category with this parent exactly once');
  }
  await setSortOrder(input.ids);
  void revalidateStore(CATEGORY_TAGS);
  return findCategories();
}

/** A category with its subcategories, for filtering products; empty if there is no such category. */
export function categoryTreeIds(id: string): Promise<string[]> {
  return findSubtreeIds(id);
}
