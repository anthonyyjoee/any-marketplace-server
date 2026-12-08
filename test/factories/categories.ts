import type { Prisma } from '@/generated/prisma/client';

type CategoryWithCountsRow = Prisma.CategoryGetPayload<{
  include: { _count: { select: { products: true; children: true } } };
}>;

/** An in-memory category row with counts, for unit tests (no database). */
export function buildCategory(
  overrides: Partial<CategoryWithCountsRow> = {},
): CategoryWithCountsRow {
  return {
    id: '3f8a1c2e-5b6d-4e7f-8a9b-0c1d2e3f4a5b',
    parentId: null,
    slugId: 'kopi',
    slugEn: 'coffee',
    nameId: 'Kopi',
    nameEn: 'Coffee',
    sort: 0,
    createdAt: new Date('2026-12-04T03:15:00.000Z'),
    updatedAt: new Date('2026-12-04T03:15:00.000Z'),
    _count: { products: 0, children: 0 },
    ...overrides,
  };
}
