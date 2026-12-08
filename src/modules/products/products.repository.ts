import type { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/lib/db';

import type { AdminProductSort } from './products.constants';
import type { ListProductsQuery } from './products.schemas';

const productDetail = {
  variants: { orderBy: [{ sort: 'asc' }, { createdAt: 'asc' }] },
} as const satisfies Prisma.ProductInclude;

const productListRow = {
  variants: { select: { price: true, stock: true, isActive: true } },
  images: { select: { url: true }, orderBy: { sort: 'asc' }, take: 1 },
} as const satisfies Prisma.ProductInclude;

export type ProductDetail = Prisma.ProductGetPayload<{ include: typeof productDetail }>;
export type ProductListRow = Prisma.ProductGetPayload<{ include: typeof productListRow }>;

export function findProductById(id: string): Promise<ProductDetail | null> {
  return prisma.product.findUnique({ where: { id }, include: productDetail });
}

export type ProductFilters = Pick<ListProductsQuery, 'q' | 'status' | 'type' | 'categoryId'>;

const ORDER_BY: Record<AdminProductSort, Prisma.ProductOrderByWithRelationInput[]> = {
  'updatedAt:desc': [{ updatedAt: 'desc' }],
  'createdAt:desc': [{ createdAt: 'desc' }],
  'createdAt:asc': [{ createdAt: 'asc' }],
  'name:asc': [{ nameId: 'asc' }],
};

function whereFor({ q, status, type, categoryId }: ProductFilters): Prisma.ProductWhereInput {
  const contains = { contains: q, mode: 'insensitive' } as const;
  return {
    // Archived products only show when asked for.
    status: status ?? { not: 'archived' },
    ...(type && { type }),
    ...(categoryId && { categoryId }),
    ...(q && {
      OR: [{ nameId: contains }, { nameEn: contains }, { variants: { some: { sku: contains } } }],
    }),
  };
}

/** One page of products and the total, newest change first unless sorted otherwise. */
export async function findProductPage(
  filters: ProductFilters,
  sort: AdminProductSort,
  page: { skip: number; take: number },
): Promise<{ rows: ProductListRow[]; total: number }> {
  const where = whereFor(filters);
  // The id breaks ties, so pages never repeat or skip a product.
  const orderBy = [...ORDER_BY[sort], { id: 'asc' as const }];
  const [rows, total] = await prisma.$transaction([
    prisma.product.findMany({ where, orderBy, include: productListRow, ...page }),
    prisma.product.count({ where }),
  ]);
  return { rows, total };
}

/** Another product already using either slug (the one being edited is excluded). */
export function findProductWithSlug(
  slug: { id?: string; en?: string },
  excludeId?: string,
): Promise<{ slugId: string; slugEn: string } | null> {
  const or = [...(slug.id ? [{ slugId: slug.id }] : []), ...(slug.en ? [{ slugEn: slug.en }] : [])];
  if (or.length === 0) return Promise.resolve(null);
  return prisma.product.findFirst({
    where: { OR: or, ...(excludeId && { id: { not: excludeId } }) },
    select: { slugId: true, slugEn: true },
  });
}

/** Whether another variant has this SKU, ignoring case (`kopi-1` and `KOPI-1` are the same). */
export async function isSkuUsed(sku: string, excludeVariantId?: string): Promise<boolean> {
  const variant = await prisma.productVariant.findFirst({
    where: {
      sku: { equals: sku, mode: 'insensitive' },
      ...(excludeVariantId && { id: { not: excludeVariantId } }),
    },
    select: { id: true },
  });
  return variant !== null;
}

export async function categoryExists(id: string): Promise<boolean> {
  return (await prisma.category.count({ where: { id } })) > 0;
}

export function insertProduct(data: Prisma.ProductUncheckedCreateInput): Promise<ProductDetail> {
  return prisma.product.create({ data, include: productDetail });
}

export function updateProductById(
  id: string,
  data: Prisma.ProductUncheckedUpdateInput,
): Promise<ProductDetail> {
  return prisma.product.update({ where: { id }, data, include: productDetail });
}
