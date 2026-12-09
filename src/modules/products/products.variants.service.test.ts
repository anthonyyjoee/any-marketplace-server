import { beforeEach, describe, expect, it, vi } from 'vitest';

import { revalidateStore } from '@/lib/revalidate';
import { buildImage, buildProduct, buildVariant } from '@test/factories/products';
import { uniqueViolation } from '@test/fakes/db-errors';

import type { OptionsChange } from './products.repository';
import type { ProductOption } from './products.variants';
import { setProductOptions, updateVariant } from './products.variants.service';

const repository = vi.hoisted(() => ({
  findProductById: vi.fn(),
  findUsedSkus: vi.fn(),
  isSkuUsed: vi.fn(),
  saveOptionsChange: vi.fn(),
  updateVariantById: vi.fn(),
}));

vi.mock('./products.repository', () => repository);
vi.mock('@/lib/revalidate', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  revalidateStore: vi.fn(),
}));

const label = (text: string) => ({ id: text, en: text });
const option = (
  key: string,
  values: string[],
  splitsStock = true,
): ProductOption & { splitsStock: boolean } => ({
  key,
  name: label(key),
  values: values.map((value) => ({ key: value, label: label(value) })),
  splitsStock,
});

beforeEach(() => {
  vi.resetAllMocks();
  repository.findUsedSkus.mockResolvedValue(new Set());
  repository.isSkuUsed.mockResolvedValue(false);
});

function savedChange(): OptionsChange {
  const [, change] = repository.saveOptionsChange.mock.calls[0] as [string, OptionsChange];
  return change;
}

describe('setProductOptions', () => {
  it('keeps the only variant as the first value and adds the rest without stock', async () => {
    const product = buildProduct();
    repository.findProductById.mockResolvedValue(product);
    const options = [option('size', ['250g', '500g'])];

    await setProductOptions(product.id, { options });

    expect(repository.saveOptionsChange).toHaveBeenCalledWith(product.id, {
      options,
      keep: [
        {
          id: product.variants[0]?.id,
          optionValues: { size: '250g' },
          sort: 0,
          pool: '["250g"]',
        },
      ],
      create: [
        {
          sku: 'GAYO-COFFEE-500G',
          optionValues: { size: '500g' },
          sort: 1,
          pool: '["500g"]',
          price: 85_000n,
          compareAtPrice: null,
          stock: 0,
          weightG: 250,
          lengthCm: null,
          widthCm: null,
          heightCm: null,
        },
      ],
      remove: [],
      // The first value keeps the variant's pool and its stock; the new one starts empty.
      pools: new Map([
        ['["250g"]', { keep: product.variants[0]?.stockPoolId, merge: [] }],
        ['["500g"]', { keep: null, merge: [] }],
      ]),
      unlinkImages: [],
    });
  });

  it('unlinks the images of option values that are gone', async () => {
    const dark = buildImage({ id: 'dark', optionKey: 'roast', optionValue: 'dark' });
    const light = buildImage({ id: 'light', optionKey: 'roast', optionValue: 'light' });
    const plain = buildImage({ id: 'plain' });
    const product = buildProduct({ images: [dark, light, plain] });
    repository.findProductById.mockResolvedValue(product);

    await setProductOptions(product.id, { options: [option('roast', ['dark', 'medium'])] });

    expect(savedChange().unlinkImages).toEqual(['light']);
  });

  it('gives values of an option that doesn’t split stock one pool, adding up their stock', async () => {
    const whole = buildVariant({ id: 'whole', optionValues: { grind: 'whole' }, stock: 4 });
    const ground = buildVariant({ id: 'ground', optionValues: { grind: 'ground' }, stock: 6 });
    const product = buildProduct({
      options: [option('grind', ['whole', 'ground'])],
      variants: [whole, ground],
    });
    repository.findProductById.mockResolvedValue(product);

    await setProductOptions(product.id, { options: [option('grind', ['whole', 'ground'], false)] });

    const change = savedChange();
    expect(change.keep.map(({ id, pool }) => [id, pool])).toEqual([
      ['whole', '[]'],
      ['ground', '[]'],
    ]);
    expect(change.pools).toEqual(new Map([['[]', { keep: 'whole', merge: ['ground'] }]]));
  });

  it('splits a shared pool again: the first value keeps the stock, the others start empty', async () => {
    const shared = { stockPoolId: 'pool', stock: 9 };
    const product = buildProduct({
      options: [option('grind', ['whole', 'ground'], false)],
      variants: [
        buildVariant({ id: 'whole', optionValues: { grind: 'whole' }, ...shared }),
        buildVariant({ id: 'ground', optionValues: { grind: 'ground' }, ...shared }),
      ],
    });
    repository.findProductById.mockResolvedValue(product);

    await setProductOptions(product.id, { options: [option('grind', ['whole', 'ground'])] });

    expect(savedChange().pools).toEqual(
      new Map([
        ['["whole"]', { keep: 'pool', merge: [] }],
        ['["ground"]', { keep: null, merge: [] }],
      ]),
    );
  });

  it('copies the price of the closest variant', async () => {
    const product = buildProduct({
      options: [option('size', ['250g', '500g'])],
      variants: [
        buildVariant({ id: 'small', optionValues: { size: '250g' }, price: 85_000n }),
        buildVariant({ id: 'large', optionValues: { size: '500g' }, price: 150_000n, sort: 1 }),
      ],
    });
    repository.findProductById.mockResolvedValue(product);

    await setProductOptions(product.id, {
      options: [option('size', ['250g', '500g']), option('grind', ['whole', 'ground'])],
    });

    const prices = savedChange().create.map(({ optionValues, price }) => [optionValues, price]);
    expect(prices).toEqual([
      [{ size: '250g', grind: 'ground' }, 85_000n],
      [{ size: '500g', grind: 'ground' }, 150_000n],
    ]);
  });

  it('numbers a generated SKU past one in use and past its siblings', async () => {
    repository.findProductById.mockResolvedValue(buildProduct());
    repository.findUsedSkus
      .mockResolvedValueOnce(new Set(['GAYO-COFFEE-1-KG']))
      .mockResolvedValue(new Set());

    await setProductOptions('id', { options: [option('size', ['250g', '1-kg', '1_kg'])] });

    expect(
      savedChange()
        .create.map(({ sku }) => sku)
        .sort(),
    ).toEqual(['GAYO-COFFEE-1-KG-2', 'GAYO-COFFEE-1-KG-3']);
  });

  it('prefers a variant on sale over a switched-off one and removes the rest', async () => {
    const product = buildProduct({
      variants: [
        buildVariant({ id: 'retired', optionValues: { size: '1kg' }, isActive: false }),
        buildVariant({ id: 'on-sale', optionValues: { size: '250g' }, sort: 1 }),
      ],
    });
    repository.findProductById.mockResolvedValue(product);

    await setProductOptions(product.id, { options: [] });

    expect(savedChange()).toMatchObject({
      keep: [{ id: 'on-sale', optionValues: {}, sort: 0 }],
      create: [],
      remove: ['retired'],
    });
  });

  it('throws NOT_FOUND for a missing product and INTERNAL_ERROR for one without variants', async () => {
    repository.findProductById.mockResolvedValueOnce(null);
    await expect(setProductOptions('id', { options: [] })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });

    repository.findProductById.mockResolvedValueOnce(buildProduct({ variants: [] }));
    await expect(setProductOptions('id', { options: [] })).rejects.toMatchObject({
      code: 'INTERNAL_ERROR',
    });
    expect(repository.saveOptionsChange).not.toHaveBeenCalled();
  });

  it('turns a race on a generated SKU into SKU_TAKEN', async () => {
    repository.findProductById.mockResolvedValue(buildProduct());
    repository.saveOptionsChange.mockRejectedValue(uniqueViolation('product_variants_sku_key'));

    await expect(
      setProductOptions('id', { options: [option('size', ['250g', '500g'])] }),
    ).rejects.toMatchObject({ code: 'SKU_TAKEN', details: [{ path: 'body.options' }] });
  });
});

describe('updateVariant', () => {
  const product = buildProduct();
  const variant = buildVariant();

  beforeEach(() => repository.findProductById.mockResolvedValue(product));

  it('changes the given fields', async () => {
    await updateVariant(product.id, variant.id, {
      sku: 'GAYO-250-NEW',
      weightG: 260,
      isActive: false,
    });

    expect(repository.isSkuUsed).toHaveBeenCalledWith('GAYO-250-NEW', variant.id);
    expect(repository.updateVariantById).toHaveBeenCalledWith(product.id, variant.id, {
      sku: 'GAYO-250-NEW',
      weightG: 260,
      lengthCm: undefined,
      widthCm: undefined,
      heightCm: undefined,
      isActive: false,
    });
  });

  it('ignores weight and size on a digital product', async () => {
    const digital = buildProduct({
      type: 'digital',
      digitalDelivery: 'file',
      variants: [buildVariant({ weightG: null })],
    });
    repository.findProductById.mockResolvedValue(digital);

    await updateVariant(digital.id, variant.id, { weightG: 100, lengthCm: 10, isActive: true });

    expect(repository.updateVariantById).toHaveBeenCalledWith(digital.id, variant.id, {
      isActive: true,
    });
  });

  it('throws NOT_FOUND for a variant of another product', async () => {
    await expect(updateVariant(product.id, 'other', { isActive: false })).rejects.toMatchObject({
      code: 'NOT_FOUND',
      status: 404,
    });
  });

  it('throws SKU_TAKEN when the SKU is in use, before or during the write', async () => {
    repository.isSkuUsed.mockResolvedValueOnce(true);
    await expect(updateVariant(product.id, variant.id, { sku: 'USED' })).rejects.toMatchObject({
      code: 'SKU_TAKEN',
      details: [{ path: 'body.sku' }],
    });

    repository.updateVariantById.mockRejectedValue(uniqueViolation('product_variants_sku_key'));
    await expect(updateVariant(product.id, variant.id, { sku: 'NEW' })).rejects.toMatchObject({
      code: 'SKU_TAKEN',
    });
  });
});

describe('telling the store', () => {
  it('names the product after its options or a variant change', async () => {
    const product = buildProduct();
    repository.findProductById.mockResolvedValue(product);

    await setProductOptions(product.id, { options: [option('size', ['250g', '500g'])] });
    await updateVariant(product.id, buildVariant().id, { isActive: false });

    expect(revalidateStore).toHaveBeenCalledTimes(2);
    expect(revalidateStore).toHaveBeenCalledWith(['products', `product:${product.id}`]);
  });
});
