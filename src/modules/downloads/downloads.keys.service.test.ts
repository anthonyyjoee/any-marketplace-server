import { beforeEach, describe, expect, it, vi } from 'vitest';

import { logger } from '@/lib/logger';

import { assignLicenseKeys, getLowKeyStock } from './downloads.keys.service';

const repository = vi.hoisted(() => ({
  findKeyItems: vi.fn(),
  assignKeys: vi.fn(),
  countUnusedKeys: vi.fn(),
  findKeyStockOfOrder: vi.fn(),
}));

vi.mock('./downloads.repository', () => repository);

const tx = { tx: true } as never;
const now = new Date('2026-12-10T10:30:00Z');

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
  vi.spyOn(logger, 'error').mockImplementation(() => undefined);
  repository.countUnusedKeys.mockResolvedValue(50);
});

describe('assignLicenseKeys', () => {
  it('gives each item one key per unit it is still missing', async () => {
    repository.findKeyItems.mockResolvedValue([
      { id: 'item-1', productId: 'p1', quantity: 2, assigned: 0 },
      { id: 'item-2', productId: 'p2', quantity: 3, assigned: 1 },
    ]);
    repository.assignKeys.mockImplementation((_tx, _item, count: number) => Promise.resolve(count));

    const result = await assignLicenseKeys(tx, 'order-1', now);

    expect(repository.assignKeys).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ id: 'item-1' }),
      2,
      now,
    );
    expect(repository.assignKeys).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ id: 'item-2' }),
      2,
      now,
    );
    expect(result).toEqual({ assigned: 4, short: [], low: [] });
  });

  it('assigns nothing to an item that has all its keys', async () => {
    repository.findKeyItems.mockResolvedValue([
      { id: 'item-1', productId: 'p1', quantity: 1, assigned: 1 },
    ]);

    await assignLicenseKeys(tx, 'order-1', now);

    expect(repository.assignKeys).not.toHaveBeenCalled();
    expect(repository.countUnusedKeys).not.toHaveBeenCalled();
  });

  it('reports an item the pool ran out for, and a pool running low', async () => {
    repository.findKeyItems.mockResolvedValue([
      { id: 'item-1', productId: 'p1', quantity: 3, assigned: 0 },
    ]);
    repository.assignKeys.mockResolvedValue(1);
    repository.countUnusedKeys.mockResolvedValue(0);

    const result = await assignLicenseKeys(tx, 'order-1', now);

    expect(result).toEqual({
      assigned: 1,
      short: [{ orderItemId: 'item-1', missing: 2 }],
      low: [{ productId: 'p1', left: 0 }],
    });
    expect(logger.error).toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalled();
  });

  it('warns below 10 unused keys, not at 10', async () => {
    repository.findKeyItems.mockResolvedValue([
      { id: 'item-1', productId: 'p1', quantity: 1, assigned: 0 },
    ]);
    repository.assignKeys.mockResolvedValue(1);
    repository.countUnusedKeys.mockResolvedValueOnce(10).mockResolvedValueOnce(9);

    const atTen = await assignLicenseKeys(tx, 'order-1', now);
    const atNine = await assignLicenseKeys(tx, 'order-1', now);

    expect(atTen.low).toEqual([]);
    expect(atNine.low).toEqual([{ productId: 'p1', left: 9 }]);
  });
});

describe('getLowKeyStock', () => {
  it('names the order’s products with fewer than 10 unused keys', async () => {
    repository.findKeyStockOfOrder.mockResolvedValue([
      { productId: 'p1', nameId: 'Lisensi A', nameEn: 'License A', left: 9 },
      { productId: 'p2', nameId: 'Lisensi B', nameEn: 'License B', left: 10 },
      { productId: 'p3', nameId: 'Lisensi C', nameEn: 'License C', left: 0 },
    ]);

    expect(await getLowKeyStock('order-1')).toEqual([
      { productId: 'p1', name: { id: 'Lisensi A', en: 'License A' }, left: 9 },
      { productId: 'p3', name: { id: 'Lisensi C', en: 'License C' }, left: 0 },
    ]);
  });
});
