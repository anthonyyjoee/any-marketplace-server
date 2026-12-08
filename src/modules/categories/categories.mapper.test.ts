import { describe, expect, it } from 'vitest';

import { buildCategory } from '@test/factories/categories';

import { toAdminCategory } from './categories.mapper';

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
