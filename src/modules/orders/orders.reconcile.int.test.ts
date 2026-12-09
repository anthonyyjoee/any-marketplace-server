import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/lib/db';
import { placeOrder } from '@/modules/checkout/checkout.service';
import { createFakePayment } from '@/providers/payment/fake/fake.payment';
import { setPayments } from '@/providers/payment/payment';
import { createPhysicalProduct, deleteTestCatalog } from '@test/factories/catalog';
import { deleteTestOrders, TEST_EMAIL_DOMAIN } from '@test/factories/orders';

import { reconcilePendingPayments } from './orders.reconcile.service';
import { recordPayment } from './orders.service';

const payments = createFakePayment();
let settingsBefore: Prisma.JsonValue | undefined;

beforeAll(async () => {
  settingsBefore = (await prisma.setting.findUnique({ where: { key: 'shipping' } }))?.value;
  await prisma.setting.deleteMany({ where: { key: 'shipping' } });
  setPayments(payments);
});

afterAll(async () => {
  setPayments(undefined);
  await deleteTestOrders();
  await prisma.cart.deleteMany({ where: { guestTokenHash: { startsWith: 'reconcile-test-' } } });
  await deleteTestCatalog();
  if (settingsBefore) {
    await prisma.setting.create({ data: { key: 'shipping', value: settingsBefore } });
  }
});

/** An order with its fake payment, started 10 minutes ago. */
async function orderWithPayment() {
  const product = await createPhysicalProduct({}, { stock: 5 });
  const variant = product.variants[0];
  const guestTokenHash = `reconcile-test-${randomUUID()}`;
  await prisma.cart.create({
    data: { guestTokenHash, items: { create: { variantId: variant?.id ?? '', quantity: 1 } } },
  });
  const order = await placeOrder({
    owner: { guestTokenHash },
    userId: null,
    idempotencyKey: null,
    locale: 'id',
    contact: { email: `reconcile${TEST_EMAIL_DOMAIN}`, name: 'Budi', phone: '+6281234567890' },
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
  const created = await payments.createPayment({
    orderNumber: order.number,
    amount: order.total,
    description: 'Order',
    customer: { name: 'Budi', email: `reconcile${TEST_EMAIL_DOMAIN}`, phone: '+6281234567890' },
    items: [],
    shippingCost: order.shippingCost,
    expiresInSeconds: 1800,
    returnUrl: 'https://store.example/id/checkout/return',
    locale: 'id',
  });
  await recordPayment({ orderId: order.id, provider: 'fake', amount: order.total, ...created });
  await prisma.payment.updateMany({
    where: { providerRef: created.providerRef },
    data: { createdAt: new Date(Date.now() - 10 * 60_000) },
  });
  return { order, ref: created.providerRef };
}

describe('reconcilePendingPayments', () => {
  it('marks paid an order whose callback never came, and leaves pending ones', async () => {
    const paid = await orderWithPayment();
    const waiting = await orderWithPayment();
    payments.pay(paid.ref);

    await reconcilePendingPayments();
    await reconcilePendingPayments();

    const [paidOrder, waitingOrder] = await Promise.all([
      prisma.order.findUniqueOrThrow({ where: { id: paid.order.id }, include: { payments: true } }),
      prisma.order.findUniqueOrThrow({ where: { id: waiting.order.id } }),
    ]);
    expect(paidOrder.status).toBe('paid');
    expect(paidOrder.payments[0]).toMatchObject({ status: 'paid', method: 'QRIS' });
    expect(waitingOrder.status).toBe('pending_payment');
  });
});
