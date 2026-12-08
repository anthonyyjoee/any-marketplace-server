import { beforeEach, describe, expect, it, vi } from 'vitest';

import { listStoreProducts } from './products.public.service';

const repository = vi.hoisted(() => ({ findStorePage: vi.fn() }));
const categories = vi.hoisted(() => ({ categoryTreeIds: vi.fn() }));

vi.mock('./products.public.repository', () => repository);
vi.mock('@/modules/categories/categories.service', () => categories);

const query = { page: 2, pageSize: 10, locale: 'id', sort: 'price:asc' } as const;

beforeEach(() => {
  vi.resetAllMocks();
  repository.findStorePage.mockResolvedValue({ rows: [], total: 25 });
});

describe('listStoreProducts', () => {
  it('passes the filters and page, and returns the page meta', async () => {
    const result = await listStoreProducts({ ...query, q: 'kopi', ids: 'a,b' });

    expect(repository.findStorePage).toHaveBeenCalledWith(
      { categoryIds: undefined, q: 'kopi', ids: ['a', 'b'] },
      'price:asc',
      { skip: 10, take: 10 },
    );
    expect(result.meta).toEqual({ page: 2, pageSize: 10, total: 25, totalPages: 3 });
    expect(categories.categoryTreeIds).not.toHaveBeenCalled();
  });

  it('filters by a category with its subcategories', async () => {
    categories.categoryTreeIds.mockResolvedValue(['parent', 'child']);

    await listStoreProducts({ ...query, categoryId: 'parent' });

    expect(repository.findStorePage).toHaveBeenCalledWith(
      expect.objectContaining({ categoryIds: ['parent', 'child'] }),
      'price:asc',
      { skip: 10, take: 10 },
    );
  });
});
