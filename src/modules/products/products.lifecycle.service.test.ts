import { beforeEach, describe, expect, it, vi } from 'vitest';

import { revalidateStore } from '@/lib/revalidate';
import { buildImage, buildProduct, buildVariant } from '@test/factories/products';
import { uniqueViolation } from '@test/fakes/db-errors';

import { archiveProduct, archiveProducts, duplicateProduct } from './products.lifecycle.service';
import type { NewProduct, NewVariant } from './products.repository';

const repository = vi.hoisted(() => ({
  findProductById: vi.fn(),
  findProductWithSlug: vi.fn(),
  findUsedSkus: vi.fn(),
  insertProduct: vi.fn(),
  updateProductById: vi.fn(),
  findProductStatuses: vi.fn(),
  archiveProductsById: vi.fn(),
}));

vi.mock('./products.repository', () => repository);
vi.mock('@/lib/revalidate', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  revalidateStore: vi.fn(),
}));

const options = [{ key: 'size', name: { id: 'Ukuran', en: 'Size' }, values: [] }];
const original = buildProduct({
  options,
  images: [buildImage({ optionKey: 'size', optionValue: '250g' })],
  variants: [
    buildVariant({ sku: 'gayo-250', optionValues: { size: '250g' }, stock: 10 }),
    buildVariant({ id: 'second', sku: 'GAYO-500', optionValues: { size: '500g' }, sort: 1 }),
  ],
});

beforeEach(() => {
  vi.resetAllMocks();
  repository.findProductById.mockResolvedValue(original);
  repository.findProductWithSlug.mockResolvedValue(null);
  repository.findUsedSkus.mockResolvedValue(new Set());
});

function inserted(): NewProduct {
  const [data] = repository.insertProduct.mock.calls[0] as [NewProduct, NewVariant[]];
  return data;
}

function insertedVariants(): NewVariant[] {
  const [, variants] = repository.insertProduct.mock.calls[0] as [NewProduct, NewVariant[]];
  return variants;
}

describe('archiveProduct', () => {
  it('sets the status to archived', async () => {
    await archiveProduct(original.id);

    expect(repository.updateProductById).toHaveBeenCalledWith(original.id, { status: 'archived' });
  });

  it('throws NOT_FOUND for a missing product', async () => {
    repository.findProductById.mockResolvedValue(null);

    await expect(archiveProduct('id')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(repository.updateProductById).not.toHaveBeenCalled();
  });
});

describe('duplicateProduct', () => {
  it('creates a draft copy with options, variants without stock, and images', async () => {
    await duplicateProduct(original.id);

    const data = inserted();
    expect(data).toMatchObject({
      status: 'draft',
      nameId: 'Kopi Gayo (salinan)',
      nameEn: 'Gayo Coffee (copy)',
      slugId: 'kopi-gayo-salinan',
      slugEn: 'gayo-coffee-copy',
      options,
      images: {
        create: [
          {
            url: original.images[0]?.url,
            altId: 'Biji kopi Gayo',
            optionKey: 'size',
            optionValue: '250g',
            sort: 0,
          },
        ],
      },
    });
    // Each copied variant names its original's pool, so variants that shared one still do.
    expect(insertedVariants()).toEqual([
      expect.objectContaining({
        sku: 'GAYO-250-COPY',
        optionValues: { size: '250g' },
        stock: 0,
        pool: original.variants[0]?.stockPoolId,
      }),
      expect.objectContaining({
        sku: 'GAYO-500-COPY',
        price: 85_000n,
        sort: 1,
        stock: 0,
        pool: 'second',
      }),
    ]);
  });

  it('numbers the slugs and SKUs past ones in use', async () => {
    repository.findProductWithSlug
      .mockResolvedValueOnce({ slugId: 'kopi-gayo-salinan', slugEn: 'x' })
      .mockResolvedValue(null);
    repository.findUsedSkus.mockResolvedValueOnce(new Set(['GAYO-250-COPY']));

    await duplicateProduct(original.id);

    expect(inserted()).toMatchObject({
      slugId: 'kopi-gayo-salinan-2',
      slugEn: 'gayo-coffee-copy-2',
    });
    const skus = insertedVariants().map(({ sku }) => sku);
    expect(skus.sort()).toEqual(['GAYO-250-COPY-2', 'GAYO-500-COPY']);
  });

  it('keeps long names and slugs within their limits', async () => {
    repository.findProductById.mockResolvedValue(
      buildProduct({ nameEn: 'A'.repeat(120), slugEn: `${'a'.repeat(99)}b` }),
    );

    await duplicateProduct(original.id);

    expect(inserted().nameEn).toBe(`${'A'.repeat(113)} (copy)`);
    expect(inserted().slugEn).toBe(`${'a'.repeat(95)}-copy`);
  });

  it('gives up with SLUG_TAKEN when every slug tried is taken', async () => {
    repository.findProductWithSlug.mockResolvedValue({ slugId: 'x', slugEn: 'y' });

    await expect(duplicateProduct(original.id)).rejects.toMatchObject({ code: 'SLUG_TAKEN' });
    expect(repository.insertProduct).not.toHaveBeenCalled();
  });

  it.each([
    ['products_slug_en_key', 'SLUG_TAKEN'],
    ['product_variants_sku_key', 'SKU_TAKEN'],
  ])('turns a race on %s into %s', async (index, code) => {
    repository.insertProduct.mockRejectedValue(uniqueViolation(index));

    await expect(duplicateProduct(original.id)).rejects.toMatchObject({ code, status: 409 });
  });
});

describe('telling the store', () => {
  it('names an archived product, but not a copy, which starts as a draft', async () => {
    await archiveProduct(original.id);
    await duplicateProduct(original.id);

    expect(revalidateStore).toHaveBeenCalledTimes(1);
    expect(revalidateStore).toHaveBeenCalledWith(['products', `product:${original.id}`]);
  });
});

describe('archiveProducts', () => {
  it('archives each product on its own and reports what happened, in order', async () => {
    repository.findProductStatuses.mockResolvedValue(
      new Map([
        ['p1', 'active'],
        ['p2', 'archived'],
        ['p3', 'draft'],
      ]),
    );

    const results = await archiveProducts(['p1', 'p2', 'missing', 'p3']);

    expect(repository.archiveProductsById).toHaveBeenCalledWith(['p1', 'p3']);
    expect(revalidateStore).toHaveBeenCalledWith(['products', 'product:p1', 'product:p3']);
    expect(results).toEqual([
      { id: 'p1', result: 'archived' },
      { id: 'p2', result: 'already_archived' },
      { id: 'missing', result: 'not_found' },
      { id: 'p3', result: 'archived' },
    ]);
  });

  it('changes nothing when none can be archived', async () => {
    repository.findProductStatuses.mockResolvedValue(new Map([['p2', 'archived']]));

    await archiveProducts(['p2']);

    expect(repository.archiveProductsById).not.toHaveBeenCalled();
    expect(revalidateStore).not.toHaveBeenCalled();
  });
});
