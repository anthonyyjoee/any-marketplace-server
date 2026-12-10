import { randomUUID } from 'node:crypto';

import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createApp } from '@/app';
import { prisma } from '@/lib/db';
import type { SignedInUser } from '@test/factories/auth';
import { createSignedInAdmin, createSignedInUser, deleteUser } from '@test/factories/auth';
import { createPhysicalProduct, deleteTestCatalog } from '@test/factories/catalog';
import { createOrder, deleteTestOrders } from '@test/factories/orders';

import { applyRefundUpdate } from './orders.refunds.service';

const app = createApp();
let admin: SignedInUser;
let customer: SignedInUser;

beforeAll(async () => {
  [admin, customer] = await Promise.all([createSignedInAdmin(), createSignedInUser()]);
});

afterAll(async () => {
  await prisma.stockReservation.deleteMany({
    where: { order: { email: { endsWith: '@orders.test' } } },
  });
  await deleteTestOrders();
  await deleteTestCatalog();
  await Promise.all([deleteUser(admin.id), deleteUser(customer.id)]);
});

/** A paid order for 2 of a product (Rp 120.000 with shipping), its stock held, paid via the fake provider. */
async function paidOrder(status: 'paid' | 'shipped' = 'paid') {
  const product = await createPhysicalProduct({}, { stock: 3 });
  const variant = product.variants[0];
  const order = await createOrder(
    [{ variantId: variant?.id ?? '', productId: product.id, price: 50_000n, quantity: 2 }],
    { status },
  );
  await prisma.stockReservation.create({
    data: {
      orderId: order.id,
      variantId: variant?.id ?? '',
      quantity: 2,
      expiresAt: new Date(),
    },
  });
  await prisma.payment.create({
    data: {
      orderId: order.id,
      provider: 'fake',
      providerRef: `fake-${randomUUID()}`,
      status: 'paid',
      amount: order.total,
    },
  });
  return { order, poolId: variant?.stockPoolId ?? '' };
}

const refund = (number: string, body: object, user: SignedInUser = admin) =>
  request(app)
    .post(`/api/v1/admin/orders/${number}/refunds`)
    .set('authorization', `Bearer ${user.accessToken}`)
    .send(body);

const poolStock = async (id: string) =>
  (await prisma.stockPool.findUniqueOrThrow({ where: { id } })).stock;

describe('POST /api/v1/admin/orders/:number/refunds', () => {
  it('refunds part, then the rest, and the order is refunded with its stock back', async () => {
    const { order, poolId } = await paidOrder();
    const reason = 'Barang habis';

    const part = await refund(order.number, { amount: 20_000, reason, method: 'provider' });
    const rest = await refund(order.number, { amount: 100_000, reason, method: 'provider' });

    expect(part.status).toBe(200);
    expect(part.body).toMatchObject({
      data: {
        status: 'paid',
        refundable: 100_000,
        canRefund: true,
        refunds: [
          {
            amount: 20_000,
            reason,
            method: 'provider',
            status: 'succeeded',
            createdBy: { id: admin.id },
          },
        ],
      },
    });
    expect(rest.body).toMatchObject({
      data: { status: 'refunded', refundable: 0, canRefund: false, nextStatuses: [] },
    });
    expect(await poolStock(poolId)).toBe(5);
    const actions = (rest.body as { data: { history: { action: string }[] } }).data.history.map(
      (entry) => entry.action,
    );
    expect(actions).toEqual(['refund.create', 'refund.create', 'status.update']);
  });

  it('keeps the stock of an order already sent', async () => {
    const { order, poolId } = await paidOrder('shipped');

    const res = await refund(order.number, {
      amount: 120_000,
      reason: 'Rusak',
      method: 'provider',
    });

    expect(res.body).toMatchObject({ data: { status: 'refunded' } });
    expect(await poolStock(poolId)).toBe(3);
  });

  it('refuses more than is left, an unpaid order, and non-admins', async () => {
    const { order } = await paidOrder();
    const unpaid = await createOrder([]);

    const tooMuch = await refund(order.number, {
      amount: 120_001,
      reason: 'x',
      method: 'provider',
    });
    const notPaid = await refund(unpaid.number, { amount: 1, reason: 'x', method: 'provider' });
    const asCustomer = await refund(
      order.number,
      { amount: 1, reason: 'x', method: 'provider' },
      customer,
    );

    expect(tooMuch.status).toBe(409);
    expect(tooMuch.body).toMatchObject({
      error: { code: 'REFUND_TOO_LARGE', details: { refundable: 120_000 } },
    });
    expect(notPaid.body).toMatchObject({ error: { code: 'INVALID_STATUS_TRANSITION' } });
    expect(asCustomer.status).toBe(403);
  });
});

describe('POST …/refunds by bank transfer', () => {
  it('records a refund the store paid itself, which counts at once', async () => {
    const { order, poolId } = await paidOrder();

    const res = await refund(order.number, {
      amount: 120_000,
      reason: 'Dibayar lewat VA',
      method: 'manual_bank_transfer',
      transferRef: 'BCA 0912-3344',
    });

    expect(res.body).toMatchObject({
      data: {
        status: 'refunded',
        refunds: [{ method: 'manual_bank_transfer', status: 'succeeded', amount: 120_000 }],
      },
    });
    expect(
      await prisma.refund.findFirstOrThrow({ where: { payment: { orderId: order.id } } }),
    ).toMatchObject({ providerRef: 'BCA 0912-3344' });
    expect(await poolStock(poolId)).toBe(5);
  });

  it('takes a transfer reference only for a bank transfer', async () => {
    const { order } = await paidOrder();

    const res = await refund(order.number, {
      amount: 1,
      reason: 'x',
      method: 'provider',
      transferRef: 'BCA 1',
    });

    expect(res.body).toMatchObject({
      error: { code: 'VALIDATION_ERROR', details: [{ path: 'body.transferRef' }] },
    });
  });
});

describe('applyRefundUpdate', () => {
  it('settles a pending refund from its callback, once, and ignores refunds that aren’t ours', async () => {
    const { order } = await paidOrder();
    const payment = await prisma.payment.findFirstOrThrow({ where: { orderId: order.id } });
    const pending = await prisma.refund.create({
      data: { paymentId: payment.id, amount: 120_000n, reason: 'x', method: 'provider' },
    });
    const state = {
      reference: pending.id,
      providerRef: 'rfd-1',
      status: 'succeeded' as const,
      failureCode: null,
    };

    const first = await prisma.$transaction((tx) => applyRefundUpdate(tx, 'fake', state));
    const again = await prisma.$transaction((tx) => applyRefundUpdate(tx, 'fake', state));
    const stranger = await prisma.$transaction((tx) =>
      applyRefundUpdate(tx, 'fake', { ...state, reference: 'not-a-uuid' }),
    );

    expect([first, again, stranger]).toEqual(['applied', 'unchanged', 'ignored']);
    expect(await prisma.refund.findUniqueOrThrow({ where: { id: pending.id } })).toMatchObject({
      status: 'succeeded',
      providerRef: 'rfd-1',
    });
    expect(await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).toMatchObject({
      status: 'refunded',
    });
  });
});
