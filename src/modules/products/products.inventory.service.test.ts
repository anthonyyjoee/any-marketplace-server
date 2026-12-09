import { beforeEach, describe, expect, it, vi } from 'vitest';

import { revalidateStore } from '@/lib/revalidate';
import { buildProduct, buildVariant } from '@test/factories/products';

import { setVariantPrice, setVariantStock } from './products.inventory.service';

const tx = vi.hoisted(() => ({ name: 'transaction' }));
const repository = vi.hoisted(() => ({
  findProductById: vi.fn(),
  lockVariant: vi.fn(),
  updateVariantPrices: vi.fn(),
  updatePoolStock: vi.fn(),
}));
const audit = vi.hoisted(() => ({ recordAudit: vi.fn() }));

vi.mock('./products.repository', () => repository);
vi.mock('@/modules/audit/audit.service', () => audit);
vi.mock('@/lib/db', () => ({
  prisma: { $transaction: (work: (client: typeof tx) => Promise<unknown>) => work(tx) },
}));
vi.mock('@/lib/revalidate', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  revalidateStore: vi.fn(),
}));

const ADMIN_ID = '1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e';
const product = buildProduct();
const variant = buildVariant();
const ref = { productId: product.id, variantId: variant.id };
const POOL_ID = variant.stockPoolId;

beforeEach(() => {
  vi.resetAllMocks();
  repository.findProductById.mockResolvedValue(product);
  repository.lockVariant.mockResolvedValue({
    price: 85_000n,
    compareAtPrice: null,
    stock: 10,
    stockPoolId: POOL_ID,
  });
});

describe('setVariantPrice', () => {
  it('saves the prices and audits the change in the same transaction', async () => {
    await setVariantPrice(ref, { price: 90_000, compareAtPrice: 100_000 }, ADMIN_ID);

    expect(repository.lockVariant).toHaveBeenCalledWith(tx, variant.id);
    expect(repository.updateVariantPrices).toHaveBeenCalledWith(tx, variant.id, {
      price: 90_000n,
      compareAtPrice: 100_000n,
    });
    expect(audit.recordAudit).toHaveBeenCalledWith(tx, {
      actorId: ADMIN_ID,
      entity: 'product_variant',
      entityId: variant.id,
      action: 'price.update',
      before: { price: 85_000, compareAtPrice: null },
      after: { price: 90_000, compareAtPrice: 100_000 },
    });
  });

  it('writes nothing when the prices are the same', async () => {
    repository.lockVariant.mockResolvedValue({
      price: 85_000n,
      compareAtPrice: 95_000n,
      stock: 1,
      stockPoolId: POOL_ID,
    });

    await setVariantPrice(ref, { price: 85_000, compareAtPrice: 95_000 }, ADMIN_ID);

    expect(repository.updateVariantPrices).not.toHaveBeenCalled();
    expect(audit.recordAudit).not.toHaveBeenCalled();
  });

  it('records an earlier compare-at price as a number', async () => {
    repository.lockVariant.mockResolvedValue({
      price: 85_000n,
      compareAtPrice: 95_000n,
      stock: 1,
      stockPoolId: POOL_ID,
    });

    await setVariantPrice(ref, { price: 80_000, compareAtPrice: null }, ADMIN_ID);

    expect(audit.recordAudit).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ before: { price: 85_000, compareAtPrice: 95_000 } }),
    );
  });

  it('refuses a compare-at price that is not above the price', async () => {
    await expect(
      setVariantPrice(ref, { price: 90_000, compareAtPrice: 90_000 }, ADMIN_ID),
    ).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
      details: [{ path: 'body.compareAtPrice' }],
    });
    expect(repository.lockVariant).not.toHaveBeenCalled();
  });

  it('throws NOT_FOUND for a variant of another product, or one deleted meanwhile', async () => {
    const other = { ...ref, variantId: 'other' };
    await expect(
      setVariantPrice(other, { price: 1, compareAtPrice: null }, ADMIN_ID),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });

    repository.lockVariant.mockResolvedValue(undefined);
    await expect(
      setVariantPrice(ref, { price: 1, compareAtPrice: null }, ADMIN_ID),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('setVariantStock', () => {
  it('saves the stock and audits the change when it is still what the admin saw', async () => {
    await setVariantStock(ref, { stock: 25, expectedStock: 10 }, ADMIN_ID);

    expect(repository.updatePoolStock).toHaveBeenCalledWith(tx, POOL_ID, 25);
    expect(audit.recordAudit).toHaveBeenCalledWith(tx, {
      actorId: ADMIN_ID,
      entity: 'product_variant',
      entityId: variant.id,
      action: 'stock.update',
      before: { stock: 10 },
      after: { stock: 25 },
    });
  });

  it('throws STOCK_CHANGED with the current stock when a checkout changed it', async () => {
    repository.lockVariant.mockResolvedValue({
      price: 85_000n,
      compareAtPrice: null,
      stock: 9,
      stockPoolId: POOL_ID,
    });

    await expect(
      setVariantStock(ref, { stock: 25, expectedStock: 10 }, ADMIN_ID),
    ).rejects.toMatchObject({ code: 'STOCK_CHANGED', status: 409, details: { stock: 9 } });
    expect(repository.updatePoolStock).not.toHaveBeenCalled();
  });

  it('writes nothing when the stock is the same', async () => {
    await setVariantStock(ref, { stock: 10, expectedStock: 10 }, ADMIN_ID);

    expect(repository.updatePoolStock).not.toHaveBeenCalled();
    expect(audit.recordAudit).not.toHaveBeenCalled();
  });

  it('refuses a digital product and a variant deleted meanwhile', async () => {
    repository.findProductById.mockResolvedValueOnce(
      buildProduct({ type: 'digital', digitalDelivery: 'file' }),
    );
    await expect(
      setVariantStock(ref, { stock: 5, expectedStock: 0 }, ADMIN_ID),
    ).rejects.toMatchObject({ code: 'VALIDATION_ERROR', details: [{ path: 'body.stock' }] });

    repository.lockVariant.mockResolvedValue(undefined);
    await expect(
      setVariantStock(ref, { stock: 5, expectedStock: 10 }, ADMIN_ID),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('telling the store', () => {
  it('names the product after a price or stock change, and not when nothing changed', async () => {
    await setVariantPrice(ref, { price: 90_000, compareAtPrice: null }, ADMIN_ID);
    await setVariantStock(ref, { stock: 25, expectedStock: 10 }, ADMIN_ID);
    await setVariantStock(ref, { stock: 10, expectedStock: 10 }, ADMIN_ID);

    expect(revalidateStore).toHaveBeenCalledTimes(2);
    expect(revalidateStore).toHaveBeenCalledWith(['products', `product:${product.id}`]);
  });
});
