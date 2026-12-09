import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AppError } from '@/lib/errors/app-error';
import { revalidateStore } from '@/lib/revalidate';
import { buildProduct, buildVariant } from '@test/factories/products';

import { saveVariants } from './products.bulk.service';

const tx = vi.hoisted(() => ({ name: 'transaction' }));
const repository = vi.hoisted(() => ({
  findProductById: vi.fn(),
  findSkuOwners: vi.fn(),
  lockVariants: vi.fn(),
  updateVariantRow: vi.fn<(tx: unknown, id: string, data: object) => Promise<void>>(),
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
const small = buildVariant({ id: 'aaaaaaaa-0000-4000-8000-000000000001', sku: 'KOPI-250' });
const large = buildVariant({ id: 'aaaaaaaa-0000-4000-8000-000000000002', sku: 'KOPI-500' });
const product = buildProduct({ variants: [small, large] });

function locked(stock = 10) {
  return new Map([
    [small.id, { price: 85_000n, compareAtPrice: null, stock, stockPoolId: small.stockPoolId }],
    [large.id, { price: 150_000n, compareAtPrice: null, stock, stockPoolId: large.stockPoolId }],
  ]);
}

async function refusal(work: Promise<unknown>): Promise<AppError> {
  const error = await work.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  if (!(error instanceof AppError)) throw new Error('expected an AppError');
  return error;
}

beforeEach(() => {
  vi.resetAllMocks();
  repository.findProductById.mockResolvedValue(product);
  repository.findSkuOwners.mockResolvedValue(new Map());
  repository.lockVariants.mockResolvedValue(locked());
});

describe('saveVariants', () => {
  it('saves each variant’s fields and audits price and stock changes', async () => {
    await saveVariants(
      product.id,
      {
        variants: [
          { id: small.id, price: 90_000, compareAtPrice: 100_000, stock: 12, expectedStock: 10 },
          { id: large.id, sku: 'KOPI-500G', weightG: 500, isActive: false },
        ],
      },
      ADMIN_ID,
    );

    expect(repository.lockVariants).toHaveBeenCalledWith(tx, [small.id, large.id]);
    expect(repository.updateVariantRow).toHaveBeenCalledWith(tx, small.id, {
      price: 90_000n,
      compareAtPrice: 100_000n,
    });
    expect(repository.updatePoolStock).toHaveBeenCalledWith(tx, small.stockPoolId, 12);
    expect(repository.updateVariantRow).toHaveBeenCalledWith(tx, large.id, {
      sku: 'KOPI-500G',
      isActive: false,
      weightG: 500,
    });
    expect(audit.recordAudit).toHaveBeenCalledTimes(2);
    expect(audit.recordAudit).toHaveBeenCalledWith(tx, {
      actorId: ADMIN_ID,
      entity: 'product_variant',
      entityId: small.id,
      action: 'price.update',
      before: { price: 85_000, compareAtPrice: null },
      after: { price: 90_000, compareAtPrice: 100_000 },
    });
    expect(audit.recordAudit).toHaveBeenCalledWith(tx, {
      actorId: ADMIN_ID,
      entity: 'product_variant',
      entityId: small.id,
      action: 'stock.update',
      before: { stock: 10 },
      after: { stock: 12 },
    });
    expect(revalidateStore).toHaveBeenCalled();
  });

  it('writes and audits nothing when the values are the same', async () => {
    await saveVariants(
      product.id,
      {
        variants: [
          { id: small.id, price: 85_000, compareAtPrice: null, stock: 10, expectedStock: 10 },
        ],
      },
      ADMIN_ID,
    );

    expect(repository.updateVariantRow).not.toHaveBeenCalled();
    expect(audit.recordAudit).not.toHaveBeenCalled();
    expect(revalidateStore).not.toHaveBeenCalled();
  });

  it('refuses every variant whose stock moved, saving nothing', async () => {
    repository.lockVariants.mockResolvedValue(locked(7));

    const error = await refusal(
      saveVariants(
        product.id,
        {
          variants: [
            { id: small.id, stock: 5, expectedStock: 10 },
            { id: large.id, stock: 5, expectedStock: 10 },
          ],
        },
        ADMIN_ID,
      ),
    );

    expect(error).toMatchObject({
      code: 'STOCK_CHANGED',
      status: 409,
      details: {
        variants: [
          { id: small.id, stock: 7 },
          { id: large.id, stock: 7 },
        ],
      },
    });
    expect(repository.updateVariantRow).not.toHaveBeenCalled();
  });

  describe('with variants that share a stock pool', () => {
    const whole = buildVariant({ id: 'bbbbbbbb-0000-4000-8000-000000000001', stockPoolId: 'pool' });
    const ground = buildVariant({
      id: 'bbbbbbbb-0000-4000-8000-000000000002',
      stockPoolId: 'pool',
    });
    const shared = buildProduct({ variants: [whole, ground] });
    const lockedShared = (stock: number) =>
      new Map(
        [whole, ground].map(({ id }) => [
          id,
          { price: 85_000n, compareAtPrice: null, stock, stockPoolId: 'pool' },
        ]),
      );

    beforeEach(() => {
      repository.findProductById.mockResolvedValue(shared);
      repository.lockVariants.mockResolvedValue(lockedShared(10));
    });

    it('sets the pool’s stock once and audits it once', async () => {
      await saveVariants(
        shared.id,
        {
          variants: [
            { id: whole.id, stock: 15, expectedStock: 10 },
            { id: ground.id, stock: 15, expectedStock: 10 },
          ],
        },
        ADMIN_ID,
      );

      expect(repository.updatePoolStock).toHaveBeenCalledOnce();
      expect(repository.updatePoolStock).toHaveBeenCalledWith(tx, 'pool', 15);
      expect(audit.recordAudit).toHaveBeenCalledOnce();
      expect(audit.recordAudit).toHaveBeenCalledWith(
        tx,
        expect.objectContaining({ entityId: whole.id, after: { stock: 15 } }),
      );
    });

    it('refuses two different stocks for one pool', async () => {
      const error = await refusal(
        saveVariants(
          shared.id,
          {
            variants: [
              { id: whole.id, stock: 15, expectedStock: 10 },
              { id: ground.id, stock: 12, expectedStock: 10 },
            ],
          },
          ADMIN_ID,
        ),
      );

      expect(error).toMatchObject({
        code: 'VALIDATION_ERROR',
        details: [{ path: 'body.variants.1.stock' }],
      });
      expect(repository.updatePoolStock).not.toHaveBeenCalled();
    });
  });

  it('refuses a variant of another product, a low compare-at price and stock on digital', async () => {
    const other = await refusal(
      saveVariants(product.id, { variants: [{ id: buildVariant().id, isActive: true }] }, ADMIN_ID),
    );
    const low = await refusal(
      saveVariants(
        product.id,
        { variants: [{ id: large.id, price: 100, compareAtPrice: 90 }] },
        ADMIN_ID,
      ),
    );
    repository.findProductById.mockResolvedValue({ ...product, type: 'digital' });
    const digital = await refusal(
      saveVariants(
        product.id,
        { variants: [{ id: small.id, stock: 1, expectedStock: 0 }] },
        ADMIN_ID,
      ),
    );

    expect(other.details).toMatchObject([{ path: 'body.variants.0.id' }]);
    expect(low.details).toMatchObject([{ path: 'body.variants.0.compareAtPrice' }]);
    expect(digital.details).toMatchObject([{ path: 'body.variants.0.stock' }]);
  });

  it('refuses a SKU another product has, or two variants sharing one', async () => {
    repository.findSkuOwners.mockResolvedValue(new Map([['TEH-1', 'another-variant']]));
    const elsewhere = await refusal(
      saveVariants(product.id, { variants: [{ id: small.id, sku: 'teh-1' }] }, ADMIN_ID),
    );
    const shared = await refusal(
      saveVariants(product.id, { variants: [{ id: small.id, sku: 'kopi-500' }] }, ADMIN_ID),
    );

    expect(elsewhere).toMatchObject({
      code: 'SKU_TAKEN',
      details: [{ path: 'body.variants.0.sku' }],
    });
    expect(shared).toMatchObject({ code: 'SKU_TAKEN', details: [{ path: 'body.variants.0.sku' }] });
  });

  it('lets two variants swap SKUs', async () => {
    repository.findSkuOwners.mockResolvedValue(
      new Map([
        ['KOPI-250', small.id],
        ['KOPI-500', large.id],
      ]),
    );

    await saveVariants(
      product.id,
      {
        variants: [
          { id: small.id, sku: 'KOPI-500' },
          { id: large.id, sku: 'KOPI-250' },
        ],
      },
      ADMIN_ID,
    );

    const writes = repository.updateVariantRow.mock.calls.map(([, id, data]) => [id, data]);
    expect(writes).toEqual([
      [large.id, { sku: `~${large.id}` }],
      [small.id, { sku: `~${small.id}` }],
      [small.id, { sku: 'KOPI-500' }],
      [large.id, { sku: 'KOPI-250' }],
    ]);
  });

  it('ignores weight and size on a digital product', async () => {
    repository.findProductById.mockResolvedValue({ ...product, type: 'digital' });

    await saveVariants(
      product.id,
      { variants: [{ id: small.id, weightG: 100, isActive: false }] },
      ADMIN_ID,
    );

    expect(repository.updateVariantRow).toHaveBeenCalledWith(tx, small.id, { isActive: false });
  });
});
