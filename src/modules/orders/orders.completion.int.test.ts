import { afterAll, describe, expect, it } from 'vitest';

import { prisma } from '@/lib/db';
import { createPhysicalProduct, deleteTestCatalog } from '@test/factories/catalog';
import { createOrder, deleteTestOrders } from '@test/factories/orders';

import { completeShippedOrders } from './orders.completion.service';

afterAll(async () => {
  await deleteTestOrders();
  await deleteTestCatalog();
});

const now = new Date('2026-12-20T03:00:00Z');
const daysAgo = (days: number) => new Date(now.getTime() - days * 24 * 60 * 60 * 1000);

describe('completeShippedOrders', () => {
  it('completes orders shipped over a week ago, once, with an audit record', async () => {
    const product = await createPhysicalProduct();
    const line = {
      variantId: product.variants[0]?.id ?? '',
      productId: product.id,
      price: 50_000n,
    };
    const [old, delivered, recent] = await Promise.all([
      createOrder([line], { status: 'shipped', shippedAt: daysAgo(8) }),
      createOrder([line], { status: 'delivered', shippedAt: daysAgo(10) }),
      createOrder([line], { status: 'shipped', shippedAt: daysAgo(6) }),
    ]);

    const first = await completeShippedOrders(now);
    const second = await completeShippedOrders(now);

    expect(first).toBeGreaterThanOrEqual(2);
    expect(second).toBe(0);
    const orders = await prisma.order.findMany({
      where: { id: { in: [old.id, delivered.id, recent.id] } },
      select: { id: true, status: true, completedAt: true },
    });
    expect(Object.fromEntries(orders.map((order) => [order.id, order]))).toEqual({
      [old.id]: { id: old.id, status: 'completed', completedAt: now },
      [delivered.id]: { id: delivered.id, status: 'completed', completedAt: now },
      [recent.id]: { id: recent.id, status: 'shipped', completedAt: null },
    });
    const audit = await prisma.auditLog.findMany({ where: { entityId: old.id } });
    expect(audit).toMatchObject([
      {
        actorId: null,
        action: 'status.update',
        before: { status: 'shipped' },
        after: { status: 'completed', reason: '7 days after shipping' },
      },
    ]);
  });
});
