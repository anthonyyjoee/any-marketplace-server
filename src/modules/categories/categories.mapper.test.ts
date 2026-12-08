import { describe, expect, it } from 'vitest';

import { buildCategory } from '@test/factories/categories';

import { toAdminCategory, toPublicCategory } from './categories.mapper';

describe('toAdminCategory', () => {
  it('groups both languages and exposes the counts', () => {
    const category = buildCategory({ _count: { products: 3, children: 1 } });

    expect(toAdminCategory(category)).toEqual({
      id: category.id,
      parentId: null,
      name: { id: 'Kopi', en: 'Coffee' },
      slug: { id: 'kopi', en: 'coffee' },
      sort: 0,
      productCount: 3,
      childCount: 1,
      createdAt: '2026-12-04T03:15:00.000Z',
      updatedAt: '2026-12-04T03:15:00.000Z',
    });
  });
});

describe('toPublicCategory', () => {
  it.each([
    ['id', 'Kopi', 'kopi'],
    ['en', 'Coffee', 'coffee'],
  ] as const)('gives the name and slug in %s', (locale, name, slug) => {
    expect(toPublicCategory(buildCategory(), locale)).toEqual({
      id: '3f8a1c2e-5b6d-4e7f-8a9b-0c1d2e3f4a5b',
      parentId: null,
      name,
      slug,
      sort: 0,
    });
  });
});
