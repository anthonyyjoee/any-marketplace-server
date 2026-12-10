import { randomUUID } from 'node:crypto';

import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createApp } from '@/app';
import { prisma } from '@/lib/db';
import type { SignedInUser } from '@test/factories/auth';
import { createSignedInAdmin, createSignedInUser, deleteUser } from '@test/factories/auth';
import {
  addVariant,
  createDigitalProduct,
  createPhysicalProduct,
  deleteTestCatalog,
} from '@test/factories/catalog';
import { createOrder, deleteTestOrders } from '@test/factories/orders';

import type { DashboardStats } from './stats.schemas';

const app = createApp();
let admin: SignedInUser;
let customer: SignedInUser;

beforeAll(async () => {
  [admin, customer] = await Promise.all([createSignedInAdmin(), createSignedInUser()]);
});

afterAll(async () => {
  await deleteTestOrders();
  await deleteTestCatalog();
  await Promise.all([deleteUser(admin.id), deleteUser(customer.id)]);
});

const stats = async (): Promise<DashboardStats> => {
  const res = await request(app)
    .get('/api/v1/admin/stats')
    .set('authorization', `Bearer ${admin.accessToken}`);
  expect(res.status).toBe(200);
  return (res.body as { data: DashboardStats }).data;
};

describe('GET /api/v1/admin/stats', () => {
  it('adds paid orders to revenue by the day they were paid, less refunds', async () => {
    const product = await createPhysicalProduct();
    const line = {
      variantId: product.variants[0]?.id ?? '',
      productId: product.id,
      price: 80_000n,
    };
    const before = await stats();

    const today = await createOrder([line], { status: 'paid', paidAt: new Date() });
    await createOrder([line], {
      status: 'completed',
      paidAt: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000),
    });
    await createOrder([line]);
    const payment = await prisma.payment.create({
      data: {
        orderId: today.id,
        provider: 'fake',
        providerRef: randomUUID(),
        status: 'paid',
        amount: 100_000n,
      },
    });
    await prisma.refund.createMany({
      data: [
        {
          paymentId: payment.id,
          amount: 30_000n,
          reason: 'x',
          method: 'manual_bank_transfer',
          status: 'succeeded',
        },
        {
          paymentId: payment.id,
          amount: 5_000n,
          reason: 'x',
          method: 'provider',
          status: 'pending',
        },
      ],
    });
    const after = await stats();

    const added = (period: keyof DashboardStats['revenue']) => ({
      orders: after.revenue[period].orders - before.revenue[period].orders,
      revenue: after.revenue[period].revenue - before.revenue[period].revenue,
    });
    expect(added('today')).toEqual({ orders: 1, revenue: 70_000 });
    expect(added('last7Days')).toEqual({ orders: 1, revenue: 70_000 });
    expect(added('last30Days')).toEqual({ orders: 2, revenue: 170_000 });
    expect(after.ordersByStatus.pending_payment - before.ordersByStatus.pending_payment).toBe(1);
    expect(after.ordersByStatus.completed - before.ordersByStatus.completed).toBe(1);
  });

  it('lists stock pools and license-key products running low, fewest first', async () => {
    const low = await createPhysicalProduct({}, { stock: 0 });
    const shared = await addVariant(low.id, {
      sku: `KOPI-${randomUUID().slice(0, 8)}`,
      price: 90_000n,
      stockPoolId: low.variants[0]?.stockPoolId,
    });
    const plenty = await createPhysicalProduct({}, { stock: 50 });
    const keys = await createDigitalProduct({ digitalDelivery: 'license_key' });
    const archived = await createPhysicalProduct({ status: 'archived' }, { stock: 0 });

    const { lowStock } = await stats();

    expect(lowStock.threshold).toBe(5);
    expect(lowStock.items[0]).toEqual({
      productId: keys.id,
      name: { id: 'E-book Resep', en: 'Recipe E-book' },
      kind: 'license_keys',
      units: 0,
      skus: [keys.variants[0]?.sku],
    });
    expect(lowStock.items[1]).toEqual({
      productId: low.id,
      name: { id: 'Kopi Gayo', en: 'Gayo Coffee' },
      kind: 'stock',
      units: 0,
      skus: [low.variants[0]?.sku, shared.sku].sort(),
    });
    const listed = lowStock.items.map(({ productId }) => productId);
    expect(listed).not.toContain(plenty.id);
    expect(listed).not.toContain(archived.id);
  });

  it('is for admins only', async () => {
    const res = await request(app)
      .get('/api/v1/admin/stats')
      .set('authorization', `Bearer ${customer.accessToken}`);

    expect(res.status).toBe(403);
    expect((await request(app).get('/api/v1/admin/stats')).status).toBe(401);
  });
});
