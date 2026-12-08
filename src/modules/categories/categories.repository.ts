import type { Category, Prisma } from '@/generated/prisma/client';
import { prisma } from '@/lib/db';

const withCounts = { _count: { select: { products: true, children: true } } } as const;

export type CategoryWithCounts = Prisma.CategoryGetPayload<{ include: typeof withCounts }>;

/** Sibling order first, then name, so categories with the same position still list stably. */
const listOrder = [
  { sort: 'asc' },
  { nameId: 'asc' },
] satisfies Prisma.CategoryOrderByWithRelationInput[];

export function findCategories(): Promise<CategoryWithCounts[]> {
  return prisma.category.findMany({ include: withCounts, orderBy: listOrder });
}

export function findPublicCategories(): Promise<Category[]> {
  return prisma.category.findMany({ orderBy: listOrder });
}

export function findCategoryById(id: string): Promise<CategoryWithCounts | null> {
  return prisma.category.findUnique({ where: { id }, include: withCounts });
}

/** Another category already using either slug (the one being edited is excluded). */
export function findCategoryWithSlug(
  slug: { id?: string; en?: string },
  excludeId?: string,
): Promise<Category | null> {
  const or = [...(slug.id ? [{ slugId: slug.id }] : []), ...(slug.en ? [{ slugEn: slug.en }] : [])];
  if (or.length === 0) return Promise.resolve(null);
  return prisma.category.findFirst({
    where: { OR: or, ...(excludeId && { id: { not: excludeId } }) },
  });
}

export async function findSiblingIds(parentId: string | null): Promise<string[]> {
  const siblings = await prisma.category.findMany({ where: { parentId }, select: { id: true } });
  return siblings.map(({ id }) => id);
}

export async function maxSiblingSort(parentId: string | null): Promise<number> {
  const { _max } = await prisma.category.aggregate({ where: { parentId }, _max: { sort: true } });
  return _max.sort ?? -1;
}

export function insertCategory(
  data: Prisma.CategoryUncheckedCreateInput,
): Promise<CategoryWithCounts> {
  return prisma.category.create({ data, include: withCounts });
}

export function updateCategoryById(
  id: string,
  data: Prisma.CategoryUncheckedUpdateInput,
): Promise<CategoryWithCounts> {
  return prisma.category.update({ where: { id }, data, include: withCounts });
}

export async function deleteCategoryById(id: string): Promise<void> {
  await prisma.category.delete({ where: { id } });
}

/** Sets `sort` to each id's position in the list, all or nothing. */
export async function setSortOrder(ids: string[]): Promise<void> {
  await prisma.$transaction(
    ids.map((id, sort) => prisma.category.update({ where: { id }, data: { sort } })),
  );
}

/** The category's id and its subcategories' ids (they go one level deep); empty if it's missing. */
export async function findSubtreeIds(id: string): Promise<string[]> {
  const rows = await prisma.category.findMany({
    where: { OR: [{ id }, { parentId: id }] },
    select: { id: true },
  });
  return rows.map((row) => row.id);
}
