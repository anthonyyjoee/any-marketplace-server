import { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/lib/db';
import type { Locale } from '@/lib/localized';

import type { PublicProductSort } from './products.constants';
import { variantStock } from './products.repository';

/** What a store list row needs: the variants on sale, the main image, unused keys. */
const storeListRow = {
  variants: {
    where: { isActive: true },
    select: { price: true, compareAtPrice: true, ...variantStock },
    orderBy: [{ sort: 'asc' }, { createdAt: 'asc' }],
  },
  images: {
    select: { url: true, altId: true, altEn: true },
    orderBy: [{ sort: 'asc' }, { createdAt: 'asc' }],
    take: 1,
  },
  _count: { select: { licenseKeys: { where: { orderItemId: null } } } },
} as const satisfies Prisma.ProductInclude;

export type StoreListRow = Prisma.ProductGetPayload<{ include: typeof storeListRow }>;

/** What a product page needs: variants on sale in the admin's order, the gallery, unused keys. */
const storeProduct = {
  variants: {
    where: { isActive: true },
    select: { id: true, optionValues: true, price: true, compareAtPrice: true, ...variantStock },
    orderBy: [{ sort: 'asc' }, { createdAt: 'asc' }],
  },
  images: {
    select: { url: true, altId: true, altEn: true, optionKey: true, optionValue: true },
    orderBy: [{ sort: 'asc' }, { createdAt: 'asc' }],
  },
  _count: storeListRow._count,
} as const satisfies Prisma.ProductInclude;

export type StoreProductRow = Prisma.ProductGetPayload<{ include: typeof storeProduct }>;

export type StoreFilters = {
  /** A category and its subcategories; an empty list matches nothing. */
  categoryIds?: string[];
  q?: string;
  ids?: string[];
};

// Products with their lowest price on sale; a product with no variant on sale gets NULL.
const FROM = Prisma.sql`
  FROM products p
  CROSS JOIN LATERAL (
    SELECT MIN(v.price) AS min_price
    FROM product_variants v
    WHERE v.product_id = p.id AND v.is_active
  ) prices`;

const ORDER_BY: Record<PublicProductSort, Prisma.Sql> = {
  'createdAt:desc': Prisma.sql`p.created_at DESC`,
  'price:asc': Prisma.sql`prices.min_price ASC`,
  'price:desc': Prisma.sql`prices.min_price DESC`,
};

/** `column IN (ids)`; an empty list matches nothing. */
function inIds(column: Prisma.Sql, ids: string[]): Prisma.Sql {
  if (ids.length === 0) return Prisma.sql`FALSE`;
  const list = Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`));
  return Prisma.sql`${column} IN (${list})`;
}

/** `%`, `_` and `\` in the search text match themselves, not any character. */
function containsPattern(text: string): string {
  return `%${text.replace(/[\\%_]/g, '\\$&')}%`;
}

function storeWhere({ categoryIds, q, ids }: StoreFilters): Prisma.Sql {
  const conditions = [Prisma.sql`p.status = 'active'`, Prisma.sql`prices.min_price IS NOT NULL`];
  if (categoryIds) conditions.push(inIds(Prisma.sql`p.category_id`, categoryIds));
  if (ids) conditions.push(inIds(Prisma.sql`p.id`, ids));
  if (q) {
    const pattern = containsPattern(q);
    conditions.push(Prisma.sql`(p.name_id ILIKE ${pattern} OR p.name_en ILIKE ${pattern})`);
  }
  return Prisma.join(conditions, ' AND ');
}

/**
 * One page of the store's products and the total. Sorting by price needs each product's lowest
 * price, so SQL picks the page's ids and Prisma then reads those products.
 */
export async function findStorePage(
  filters: StoreFilters,
  sort: PublicProductSort,
  page: { skip: number; take: number },
): Promise<{ rows: StoreListRow[]; total: number }> {
  const where = storeWhere(filters);
  const [idRows, [count]] = await Promise.all([
    prisma.$queryRaw<{ id: string }[]>`
      SELECT p.id ${FROM} WHERE ${where}
      ORDER BY ${ORDER_BY[sort]}, p.id
      LIMIT ${page.take} OFFSET ${page.skip}`,
    prisma.$queryRaw<{ total: bigint }[]>`SELECT COUNT(*) AS total ${FROM} WHERE ${where}`,
  ]);
  const ids = idRows.map((row) => row.id);
  const products = await prisma.product.findMany({
    where: { id: { in: ids } },
    include: storeListRow,
  });
  const byId = new Map(products.map((product) => [product.id, product]));
  // In SQL's order; a product changed between the two reads is left out.
  const rows = ids.flatMap((id) => {
    const product = byId.get(id);
    return product && product.status === 'active' && product.variants.length > 0 ? [product] : [];
  });
  return { rows, total: Number(count?.total ?? 0) };
}

/**
 * The active product with this slug in either language. Slugs are unique per language only, so
 * two products can match; the one whose slug is in the requested language wins.
 */
export async function findStoreProduct(
  slug: string,
  locale: Locale,
): Promise<StoreProductRow | null> {
  const products = await prisma.product.findMany({
    where: { status: 'active', OR: [{ slugId: slug }, { slugEn: slug }] },
    include: storeProduct,
  });
  const inLocale = products.find(
    (product) => (locale === 'id' ? product.slugId : product.slugEn) === slug,
  );
  return inLocale ?? products[0] ?? null;
}
