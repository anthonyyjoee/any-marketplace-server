import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { prisma } from '@/lib/db';
import { placeOrder } from '@/modules/checkout/checkout.service';
import { createPhysicalProduct, deleteTestCatalog } from '@test/factories/catalog';
import { deleteTestOrders, TEST_EMAIL_DOMAIN } from '@test/factories/orders';

import { releaseExpiredOrders } from './orders.expiry.service';

let settingsBefore: unknown;

beforeAll(async () => {
  settingsBefore = (await prisma.setting.findUnique({ where: { key: 'shipping' } }))?.value;
  await prisma.setting.deleteMany({ where: { key: 'shipping' } });
});

afterAll(async () => {
  await deleteTestOrders();
  await prisma.cart.deleteMany({ where: { guestTokenHash: { startsWith: 'expiry-test-' } } });
  await deleteTestCatalog();
  if (settingsBefore) {
    await prisma.setting.create({ data: { key: 'shipping', value: settingsBefore } });
  }
});

/** A pending order for 2 of a product with 5 in stock, placed 31 minutes ago. */
async function staleOrder() {
  const product = await createPhysicalProduct({}, { stock: 5 });
  const variant = product.variants[0];
  const guestTokenHash = `expiry-test-${randomUUID()}`;
  await prisma.cart.create({
    data: { guestTokenHash, items: { create: { variantId: variant?.id ?? '', quantity: 2 } } },
  });
  const order = await placeOrder({
    owner: { guestTokenHash },
    userId: null,
    idempotencyKey: null,
    locale: 'id',
    contact: { email: `expiry${TEST_EMAIL_DOMAIN}`, name: 'Budi', phone: '+6281234567890' },
    shipping: {
      recipient: 'Budi',
      phone: '+6281234567890',
      line: 'Jl. Senopati 10',
      destination: {
        id: 17544,
        province: 'DKI JAKARTA',
        city: 'JAKARTA SELATAN',
        district: 'KEBAYORAN BARU',
        subdistrict: 'SELONG',
        postalCode: '12110',
      },
      courier: 'flat',
      service: 'FLAT',
    },
  });
  await prisma.order.update({
    where: { id: order.id },
    data: { createdAt: new Date(Date.now() - 31 * 60_000) },
  });
  return { order, poolId: variant?.stockPoolId ?? '' };
}

describe('releaseExpiredOrders', () => {
  it('cancels an order left unpaid and gives its stock back, once', async () => {
    const { order, poolId } = await staleOrder();

    await releaseExpiredOrders();
    await releaseExpiredOrders();

    const saved = await prisma.order.findUniqueOrThrow({
      where: { id: order.id },
      include: { reservations: true },
    });
    expect(saved.status).toBe('cancelled');
    expect(saved.cancelledAt).not.toBeNull();
    expect(saved.reservations[0]?.releasedAt).not.toBeNull();
    const pool = await prisma.stockPool.findUniqueOrThrow({ where: { id: poolId } });
    expect(pool.stock).toBe(5);
  });

  it('leaves orders placed less than 30 minutes ago', async () => {
    const { order } = await staleOrder();
    await prisma.order.update({ where: { id: order.id }, data: { createdAt: new Date() } });

    await releaseExpiredOrders();

    const saved = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(saved.status).toBe('pending_payment');
  });
});
