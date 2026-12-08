import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getStoreProduct, listStoreProducts } from './products.public.service';

const repository = vi.hoisted(() => ({ findStorePage: vi.fn(), findStoreProduct: vi.fn() }));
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

describe('getStoreProduct', () => {
  it('looks the slug up for the requested language', async () => {
    const product = { variants: [{ price: 1n }] };
    repository.findStoreProduct.mockResolvedValue(product);

    expect(await getStoreProduct('gayo-coffee', 'en')).toBe(product);
    expect(repository.findStoreProduct).toHaveBeenCalledWith('gayo-coffee', 'en');
  });

  it('is not found when missing, or with no variant on sale', async () => {
    repository.findStoreProduct.mockResolvedValueOnce(null);
    repository.findStoreProduct.mockResolvedValueOnce({ variants: [] });

    const notFound = { code: 'NOT_FOUND', status: 404 };
    await expect(getStoreProduct('nothing', 'id')).rejects.toMatchObject(notFound);
    await expect(getStoreProduct('switched-off', 'id')).rejects.toMatchObject(notFound);
  });
});
