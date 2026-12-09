import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Transaction } from '@/lib/db';

import { returnStock, takeStock } from './products.stock.service';

const repository = vi.hoisted(() => ({ takeFromPool: vi.fn(), giveBackToPool: vi.fn() }));
const audit = vi.hoisted(() => ({ recordAudit: vi.fn() }));

vi.mock('./products.stock.repository', () => repository);
vi.mock('@/modules/audit/audit.service', () => audit);

const tx = {} as Transaction;
const context = { actorId: null, orderNumber: 'INV-20261210-0001' };

beforeEach(() => {
  vi.resetAllMocks();
});

describe('takeStock', () => {
  it('takes each pool once for all its lines, in pool order', async () => {
    repository.takeFromPool.mockResolvedValue(10);

    await takeStock(
      tx,
      [
        { variantId: 'v-ground', poolId: 'pool-b', quantity: 2 },
        { variantId: 'v-other', poolId: 'pool-a', quantity: 1 },
        { variantId: 'v-whole', poolId: 'pool-b', quantity: 3 },
      ],
      context,
    );

    expect(repository.takeFromPool.mock.calls).toEqual([
      [tx, 'pool-a', 1],
      [tx, 'pool-b', 5],
    ]);
  });

  it('records each pool change in the audit log with the order number', async () => {
    repository.takeFromPool.mockResolvedValue(4);

    await takeStock(tx, [{ variantId: 'v1', poolId: 'pool-a', quantity: 2 }], context);

    expect(audit.recordAudit).toHaveBeenCalledWith(tx, {
      actorId: null,
      entity: 'product_variant',
      entityId: 'v1',
      action: 'stock.update',
      before: { stock: 6 },
      after: { stock: 4, orderNumber: 'INV-20261210-0001' },
    });
  });

  it('throws OUT_OF_STOCK naming the variant when a pool has too few', async () => {
    repository.takeFromPool.mockResolvedValueOnce(3).mockResolvedValueOnce(null);

    await expect(
      takeStock(
        tx,
        [
          { variantId: 'v1', poolId: 'pool-a', quantity: 1 },
          { variantId: 'v2', poolId: 'pool-b', quantity: 9 },
        ],
        context,
      ),
    ).rejects.toMatchObject({ code: 'OUT_OF_STOCK', status: 409, details: { variantId: 'v2' } });
  });
});

describe('returnStock', () => {
  it('gives each pool back what its lines took, with an audit record', async () => {
    repository.giveBackToPool.mockResolvedValue(7);

    await returnStock(
      tx,
      [
        { variantId: 'v1', poolId: 'pool-a', quantity: 2 },
        { variantId: 'v2', poolId: 'pool-a', quantity: 1 },
      ],
      context,
    );

    expect(repository.giveBackToPool).toHaveBeenCalledExactlyOnceWith(tx, 'pool-a', 3);
    expect(audit.recordAudit).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        entityId: 'v1',
        before: { stock: 4 },
        after: { stock: 7, orderNumber: 'INV-20261210-0001' },
      }),
    );
  });
});
