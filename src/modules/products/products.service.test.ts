import { beforeEach, describe, expect, it, vi } from 'vitest';

import { revalidateStore } from '@/lib/revalidate';
import { buildProduct } from '@test/factories/products';
import { uniqueViolation } from '@test/fakes/db-errors';

import type { NewProduct, NewVariant } from './products.repository';
import type { CreateProductInput } from './products.schemas';
import { createProduct, updateProduct } from './products.service';

const repository = vi.hoisted(() => ({
  categoryExists: vi.fn(),
  findProductById: vi.fn(),
  findProductPage: vi.fn(),
  findProductWithSlug: vi.fn(),
  insertProduct: vi.fn(),
  findUsedSkus: vi.fn(),
  updateProductById: vi.fn(),
}));

vi.mock('./products.repository', () => repository);
vi.mock('@/lib/revalidate', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  revalidateStore: vi.fn(),
}));

const noSeo = { id: null, en: null };
const firstVariant = {
  sku: 'GAYO-250',
  price: 85_000,
  compareAtPrice: null,
  stock: 10,
  weightG: 250,
  lengthCm: 20,
  widthCm: null,
  heightCm: null,
};
const physical: CreateProductInput = {
  type: 'physical',
  digitalDelivery: null,
  categoryId: null,
  status: 'draft',
  name: { id: 'Kopi Gayo', en: 'Gayo Coffee' },
  slug: { id: 'kopi-gayo', en: 'gayo-coffee' },
  description: { id: '', en: '' },
  seo: { title: noSeo, description: noSeo },
  variant: firstVariant,
  options: [],
};

const label = (id: string, en: string) => ({ id, en });
const sizes = {
  key: 'size',
  name: label('Ukuran', 'Size'),
  values: [
    { key: '250g', label: label('250 g', '250 g') },
    { key: '500g', label: label('500 g', '500 g') },
  ],
  splitsStock: true,
};
/** With a size option: the 500 g variant first, to show they're stored in option order. */
const withOptions: CreateProductInput = {
  ...physical,
  variant: undefined,
  options: [sizes],
  variants: [
    {
      ...firstVariant,
      sku: 'GAYO-500',
      price: 150_000,
      optionValues: { size: '500g' },
      isActive: false,
    },
    { ...firstVariant, optionValues: { size: '250g' }, isActive: true },
  ],
};

beforeEach(() => {
  vi.resetAllMocks();
  repository.findProductWithSlug.mockResolvedValue(null);
  repository.findUsedSkus.mockResolvedValue(new Set());
  repository.categoryExists.mockResolvedValue(true);
  repository.insertProduct.mockResolvedValue(buildProduct());
});

describe('createProduct', () => {
  it('stores the product with its first variant, money as bigint', async () => {
    await createProduct(physical);

    const [data, variants] = repository.insertProduct.mock.calls[0] as [NewProduct, NewVariant[]];
    expect(data).toMatchObject({ type: 'physical', status: 'draft', slugId: 'kopi-gayo' });
    expect(variants).toEqual([
      {
        sku: 'GAYO-250',
        price: 85_000n,
        compareAtPrice: null,
        stock: 10,
        weightG: 250,
        lengthCm: 20,
        widthCm: null,
        heightCm: null,
        optionValues: {},
        isActive: true,
        sort: 0,
        pool: '[]',
      },
    ]);
  });

  it('stores the options and one variant per combination, in option order, some off sale', async () => {
    await createProduct(withOptions);

    const [data, variants] = repository.insertProduct.mock.calls[0] as [NewProduct, NewVariant[]];
    expect(data.options).toEqual([sizes]);
    expect(variants).toEqual([
      expect.objectContaining({
        sku: 'GAYO-250',
        optionValues: { size: '250g' },
        sort: 0,
        isActive: true,
      }),
      expect.objectContaining({
        sku: 'GAYO-500',
        price: 150_000n,
        optionValues: { size: '500g' },
        sort: 1,
        isActive: false,
      }),
    ]);
  });

  it.each([
    ['a combination has no variant', [withOptions.variants?.[0]], 'body.variants'],
    [
      'a variant is not a combination',
      [
        ...(withOptions.variants ?? []),
        { ...firstVariant, sku: 'X', optionValues: { size: '1kg' }, isActive: true },
      ],
      'body.variants.2.optionValues',
    ],
    [
      'two variants share a combination',
      [withOptions.variants?.[1], withOptions.variants?.[1]],
      'body.variants.1.optionValues',
    ],
  ])('throws VALIDATION_ERROR when %s', async (_case, variants, path) => {
    const input = { ...withOptions, variants } as CreateProductInput;

    await expect(createProduct(input)).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
      details: [{ path }],
    });
    expect(repository.insertProduct).not.toHaveBeenCalled();
  });

  it('throws SKU_TAKEN when two new variants share a SKU, naming the second', async () => {
    const variants = (withOptions.variants ?? []).map((variant) => ({ ...variant, sku: 'GAYO' }));

    await expect(createProduct({ ...withOptions, variants })).rejects.toMatchObject({
      code: 'SKU_TAKEN',
      details: [{ path: 'body.variants.1.sku' }],
    });
  });

  it('throws VALIDATION_ERROR when a product without options has no variant', async () => {
    await expect(createProduct({ ...physical, variant: undefined })).rejects.toMatchObject({
      details: [{ path: 'body.variant' }],
    });
  });

  it('gives variants that differ only in an option that doesn’t split stock one pool', async () => {
    const grinds = {
      key: 'grind',
      name: label('Gilingan', 'Grind'),
      values: [
        { key: 'whole', label: label('Biji utuh', 'Whole beans') },
        { key: 'ground', label: label('Bubuk', 'Ground') },
      ],
      splitsStock: false,
    };
    await createProduct({
      ...withOptions,
      options: [grinds],
      variants: [
        { ...firstVariant, sku: 'GAYO-A', optionValues: { grind: 'whole' }, isActive: true },
        { ...firstVariant, sku: 'GAYO-B', optionValues: { grind: 'ground' }, isActive: true },
      ],
    });

    const [, variants] = repository.insertProduct.mock.calls[0] as [NewProduct, NewVariant[]];
    expect(variants.map(({ pool, stock }) => [pool, stock])).toEqual([
      ['[]', 10],
      ['[]', 10],
    ]);
  });

  it('refuses different stock for variants that share a pool', async () => {
    const grinds = {
      key: 'grind',
      name: label('Gilingan', 'Grind'),
      values: [
        { key: 'whole', label: label('Biji utuh', 'Whole beans') },
        { key: 'ground', label: label('Bubuk', 'Ground') },
      ],
      splitsStock: false,
    };
    const input = {
      ...withOptions,
      options: [grinds],
      variants: [
        { ...firstVariant, sku: 'GAYO-A', optionValues: { grind: 'whole' }, isActive: true },
        {
          ...firstVariant,
          sku: 'GAYO-B',
          stock: 3,
          optionValues: { grind: 'ground' },
          isActive: true,
        },
      ],
    };

    await expect(createProduct(input)).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
      details: [{ path: 'body.variants.1.stock' }],
    });
    expect(repository.insertProduct).not.toHaveBeenCalled();
  });

  it('drops weight and size from a digital product', async () => {
    await createProduct({ ...physical, type: 'digital', digitalDelivery: 'file' });

    const [, variants] = repository.insertProduct.mock.calls[0] as [NewProduct, NewVariant[]];
    expect(variants).toMatchObject([{ weightG: null, lengthCm: null }]);
  });

  it.each([
    ['a digital product has no delivery method', { type: 'digital', digitalDelivery: null }],
    ['a physical product has a delivery method', { digitalDelivery: 'file' }],
    ['a physical variant has no weight', { variant: { ...firstVariant, weightG: null } }],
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

    repository.findUsedSkus.mockResolvedValue(new Set(['GAYO-250']));
    await expect(createProduct(physical)).rejects.toMatchObject({
      code: 'SKU_TAKEN',
      details: [{ path: 'body.variant.sku' }],
    });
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
    repository.findUsedSkus.mockResolvedValue(new Set(['GAYO-250']));
    await expect(createProduct(physical)).rejects.toMatchObject({ code: 'SKU_TAKEN' });

    expect(revalidateStore).toHaveBeenCalledTimes(2);
    expect(revalidateStore).toHaveBeenCalledWith(['products', `product:${product.id}`]);
  });
});
