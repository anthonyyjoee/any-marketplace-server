import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DEMO_ADDRESS } from '@seed/demo-accounts';

import { DEMO_CATALOG, resetDemoData } from './demo.service';

const env = vi.hoisted(() => ({ DEMO_RESET: false }));
const repo = vi.hoisted(() => ({
  clearActivity: vi.fn(),
  removeExtraCatalog: vi.fn(),
  restoreDemoCatalog: vi.fn(),
  findAccountIds: vi.fn(),
  restoreProfile: vi.fn(),
}));

vi.mock('@/config/env', () => ({ env }));
vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn() } }));
vi.mock('./demo.repository', () => repo);

beforeEach(() => {
  vi.clearAllMocks();
  env.DEMO_RESET = true;
  repo.clearActivity.mockResolvedValue({ orders: 3, carts: 2, auditLogs: 9 });
  repo.removeExtraCatalog.mockResolvedValue({ products: 1, categories: 0 });
  repo.restoreDemoCatalog.mockResolvedValue({ images: 1, files: 2 });
  repo.findAccountIds.mockResolvedValue(new Map([['customer@demo.test', 'c1']]));
});

describe('resetDemoData', () => {
  it('does nothing unless DEMO_RESET is on', async () => {
    env.DEMO_RESET = false;

    expect(await resetDemoData()).toBeNull();
    expect(repo.clearActivity).not.toHaveBeenCalled();
    expect(repo.removeExtraCatalog).not.toHaveBeenCalled();
  });

  it('clears activity, restores the catalog, then the demo logins that exist', async () => {
    const result = await resetDemoData();

    expect(repo.removeExtraCatalog).toHaveBeenCalledWith(DEMO_CATALOG);
    expect(repo.clearActivity.mock.invocationCallOrder[0]).toBeLessThan(
      repo.removeExtraCatalog.mock.invocationCallOrder[0] ?? 0,
    );
    expect(repo.findAccountIds).toHaveBeenCalledWith(['customer@demo.test', 'admin@demo.test']);
    expect(repo.restoreProfile).toHaveBeenCalledTimes(1);
    expect(repo.restoreProfile).toHaveBeenCalledWith(
      'c1',
      { role: 'customer', name: 'Siti Rahma', locale: 'id' },
      [DEMO_ADDRESS],
    );
    expect(result).toEqual({
      orders: 3,
      carts: 2,
      auditLogs: 9,
      products: 1,
      categories: 0,
      images: 1,
      files: 2,
      accounts: 1,
    });
  });

  it('knows every demo product, variant and asset', () => {
    expect(DEMO_CATALOG.productSlugs.length).toBeGreaterThan(0);
    expect(new Set(DEMO_CATALOG.skus).size).toBe(DEMO_CATALOG.skus.length);
    expect(DEMO_CATALOG.assetKeys.length).toBeGreaterThan(0);
  });
});
