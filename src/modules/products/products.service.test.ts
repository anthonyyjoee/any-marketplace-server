import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Prisma } from '@/generated/prisma/client';
import { revalidateStore } from '@/lib/revalidate';
import { buildProduct } from '@test/factories/products';
import { uniqueViolation } from '@test/fakes/db-errors';

import type { CreateProductInput } from './products.schemas';
import { createProduct, updateProduct } from './products.service';

const repository = vi.hoisted(() => ({
  categoryExists: vi.fn(),
  findProductById: vi.fn(),
  findProductPage: vi.fn(),
  findProductWithSlug: vi.fn(),
  insertProduct: vi.fn(),
  isSkuUsed: vi.fn(),
  updateProductById: vi.fn(),
}));

vi.mock('./products.repository', () => repository);
vi.mock('@/lib/revalidate', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  revalidateStore: vi.fn(),
}));

const noSeo = { id: null, en: null };
const physical: CreateProductInput = {
  type: 'physical',
  digitalDelivery: null,
  categoryId: null,
  status: 'draft',
  name: { id: 'Kopi Gayo', en: 'Gayo Coffee' },
  slug: { id: 'kopi-gayo', en: 'gayo-coffee' },
  description: { id: '', en: '' },
  seo: { title: noSeo, description: noSeo },
  variant: {
    sku: 'GAYO-250',
    price: 85_000,
    compareAtPrice: null,
    stock: 10,
    weightG: 250,
    lengthCm: 20,
    widthCm: null,
    heightCm: null,
  },
};

beforeEach(() => {
  vi.resetAllMocks();
  repository.findProductWithSlug.mockResolvedValue(null);
  repository.isSkuUsed.mockResolvedValue(false);
  repository.categoryExists.mockResolvedValue(true);
  repository.insertProduct.mockResolvedValue(buildProduct());
});

describe('createProduct', () => {
  it('stores the product with its first variant, money as bigint', async () => {
    await createProduct(physical);

    const [data] = repository.insertProduct.mock.calls[0] as [Prisma.ProductUncheckedCreateInput];
    expect(data).toMatchObject({ type: 'physical', status: 'draft', slugId: 'kopi-gayo' });
    expect(data.variants?.create).toEqual({
      sku: 'GAYO-250',
      price: 85_000n,
      compareAtPrice: null,
      stock: 10,
      weightG: 250,
      lengthCm: 20,
      widthCm: null,
      heightCm: null,
      sort: 0,
    });
  });

  it('drops weight and size from a digital product', async () => {
    await createProduct({ ...physical, type: 'digital', digitalDelivery: 'file' });

    const [data] = repository.insertProduct.mock.calls[0] as [Prisma.ProductUncheckedCreateInput];
    expect(data.variants?.create).toMatchObject({ weightG: null, lengthCm: null });
  });

  it.each([
    ['a digital product has no delivery method', { type: 'digital', digitalDelivery: null }],
    ['a physical product has a delivery method', { digitalDelivery: 'file' }],
    ['a physical variant has no weight', { variant: { ...physical.variant, weightG: null } }],
  ] as const)('throws VALIDATION_ERROR when %s', async (_case, change) => {
    await expect(createProduct({ ...physical, ...change })).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
    });
    expect(repository.insertProduct).not.toHaveBeenCalled();
  });

  it('throws VALIDATION_ERROR when the category does not exist', async () => {
    repository.categoryExists.mockResolvedValue(false);

    await expect(
      createProduct({ ...physical, categoryId: '0b7e2c4a-1d3f-4a5b-9c8d-7e6f5a4b3c2d' }),
    ).rejects.toMatchObject({ details: [{ path: 'body.categoryId' }] });
  });

  it('throws SLUG_TAKEN and SKU_TAKEN before writing', async () => {
    repository.findProductWithSlug.mockResolvedValueOnce({ slugId: 'x', slugEn: 'gayo-coffee' });
    await expect(createProduct(physical)).rejects.toMatchObject({
      code: 'SLUG_TAKEN',
      details: [{ path: 'body.slug.en' }],
    });

    repository.isSkuUsed.mockResolvedValue(true);
    await expect(createProduct(physical)).rejects.toMatchObject({ code: 'SKU_TAKEN' });
    expect(repository.insertProduct).not.toHaveBeenCalled();
  });

  it.each([
    ['products_slug_id_key', 'SLUG_TAKEN'],
    ['product_variants_sku_key', 'SKU_TAKEN'],
  ])('turns a race on %s into %s', async (index, code) => {
    repository.insertProduct.mockRejectedValue(uniqueViolation(index));

    await expect(createProduct(physical)).rejects.toMatchObject({ code, status: 409 });
  });
});

describe('updateProduct', () => {
  it('changes only the given fields', async () => {
    const product = buildProduct();
    repository.findProductById.mockResolvedValue(product);

    await updateProduct(product.id, { status: 'active', categoryId: null });

    expect(repository.updateProductById).toHaveBeenCalledWith(product.id, {
      status: 'active',
      categoryId: null,
    });
  });

  it('refuses a delivery method on a physical product', async () => {
    repository.findProductById.mockResolvedValue(buildProduct());

    await expect(updateProduct('id', { digitalDelivery: 'file' })).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
    });
  });

  it('throws NOT_FOUND when the product does not exist', async () => {
    repository.findProductById.mockResolvedValue(null);

    await expect(updateProduct('missing', {})).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('telling the store', () => {
  it('names the product after it is created or changed, and nothing when refused', async () => {
    const product = buildProduct();
    repository.findProductById.mockResolvedValue(product);

    await createProduct(physical);
    await updateProduct(product.id, { status: 'active' });
    repository.isSkuUsed.mockResolvedValue(true);
    await expect(createProduct(physical)).rejects.toMatchObject({ code: 'SKU_TAKEN' });

    expect(revalidateStore).toHaveBeenCalledTimes(2);
    expect(revalidateStore).toHaveBeenCalledWith(['products', `product:${product.id}`]);
  });
});
