import { randomUUID } from 'node:crypto';

import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '@/app';
import type { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/lib/db';
import { placeOrder } from '@/modules/checkout/checkout.service';
import { cancelUnpaidOrder } from '@/modules/orders/orders.cancel.service';
import { recordPayment } from '@/modules/orders/orders.service';
import { setPayments } from '@/providers/payment/payment';
import { createXenditPayment } from '@/providers/payment/xendit/xendit.payment';
import {
  createDigitalProduct,
  createPhysicalProduct,
  deleteTestCatalog,
} from '@test/factories/catalog';
import { deleteTestOrders, TEST_EMAIL_DOMAIN } from '@test/factories/orders';

const app = createApp();
const PATH = '/api/v1/webhooks/xendit';
const TOKEN = 'test-callback-token';
const refs: string[] = [];
let settingsBefore: Prisma.JsonValue | undefined;

beforeAll(async () => {
  settingsBefore = (await prisma.setting.findUnique({ where: { key: 'shipping' } }))?.value;
  await prisma.setting.deleteMany({ where: { key: 'shipping' } });
});

beforeEach(() => {
  setPayments(createXenditPayment({ secretKey: 'xnd_development_test', callbackToken: TOKEN }));
});

afterEach(() => {
  setPayments(undefined);
});

afterAll(async () => {
  await prisma.webhookEvent.deleteMany({
    where: {
      eventId: { in: refs.flatMap((ref) => [`invoice:${ref}:PAID`, `invoice:${ref}:EXPIRED`]) },
    },
  });
  await deleteTestOrders();
  await prisma.cart.deleteMany({ where: { guestTokenHash: { startsWith: 'callback-test-' } } });
  await deleteTestCatalog();
  if (settingsBefore) {
    await prisma.setting.create({ data: { key: 'shipping', value: settingsBefore } });
  }
});

/** An order for 2 of a product with `stock` in stock, waiting for its Xendit invoice. */
async function pendingOrder(stock = 5) {
  const product = await createPhysicalProduct({}, { stock });
  const variant = product.variants[0];
  const guestTokenHash = `callback-test-${randomUUID()}`;
  await prisma.cart.create({
    data: { guestTokenHash, items: { create: { variantId: variant?.id ?? '', quantity: 2 } } },
  });
  const order = await placeOrder({
    owner: { guestTokenHash },
    userId: null,
    idempotencyKey: null,
    locale: 'id',
    contact: { email: `callback${TEST_EMAIL_DOMAIN}`, name: 'Budi', phone: '+6281234567890' },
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
  const ref = `test-${randomUUID()}`;
  refs.push(ref);
  await recordPayment({
    orderId: order.id,
    provider: 'xendit',
    providerRef: ref,
    amount: order.total,
    checkoutUrl: 'https://checkout-staging.xendit.co/web/test',
    expiresAt: order.reservedUntil,
  });
  return { order, ref, poolId: variant?.stockPoolId ?? '' };
}

/** A digital-only order for an e-book, waiting for its Xendit invoice. */
async function pendingEbookOrder() {
  const product = await createDigitalProduct();
  const guestTokenHash = `callback-test-${randomUUID()}`;
  await prisma.cart.create({
    data: {
      guestTokenHash,
      items: { create: { variantId: product.variants[0]?.id ?? '', quantity: 1 } },
    },
  });
  const order = await placeOrder({
    owner: { guestTokenHash },
    userId: null,
    idempotencyKey: null,
    locale: 'en',
    contact: { email: `ebook${TEST_EMAIL_DOMAIN}`, name: 'Budi', phone: '+6281234567890' },
    shipping: null,
  });
  const ref = `test-${randomUUID()}`;
  refs.push(ref);
  await recordPayment({
    orderId: order.id,
    provider: 'xendit',
    providerRef: ref,
    amount: order.total,
    checkoutUrl: 'https://checkout-staging.xendit.co/web/test',
    expiresAt: order.reservedUntil,
  });
  return { order, ref };
}

function callback(ref: string, order: { number: string; total: bigint }, status: string) {
  return request(app)
    .post(PATH)
    .set('x-callback-token', TOKEN)
    .send({
      id: ref,
      external_id: order.number,
      status,
      amount: Number(order.total),
      payment_method: 'QR_CODE',
      payment_channel: 'QRIS',
      ...(status === 'PAID' && { paid_at: '2026-12-10T03:00:00.000Z' }),
    });
}

const stockOf = async (poolId: string) =>
  (await prisma.stockPool.findUniqueOrThrow({ where: { id: poolId } })).stock;

const saved = (id: string) =>
  prisma.order.findUniqueOrThrow({ where: { id }, include: { payments: true } });

describe('Xendit callbacks for an order', () => {
  it('marks the order paid once, keeping its stock taken', async () => {
    const { order, ref, poolId } = await pendingOrder();

    const first = await callback(ref, order, 'PAID');
    const repeat = await callback(ref, order, 'PAID');

    expect(first.body).toEqual({ data: { received: true, duplicate: false } });
    expect(repeat.body).toEqual({ data: { received: true, duplicate: true } });
    const paid = await saved(order.id);
    expect(paid.status).toBe('paid');
    expect(paid.paidAt).toEqual(new Date('2026-12-10T03:00:00.000Z'));
    expect(paid.payments[0]).toMatchObject({ status: 'paid', method: 'QR_CODE QRIS' });
    expect(await stockOf(poolId)).toBe(3);
    const audits = await prisma.auditLog.count({
      where: { entity: 'order', entityId: order.id, action: 'status.update' },
    });
    expect(audits).toBe(1);
  });

  it('completes a digital-only order on payment and opens its download', async () => {
    const { order, ref } = await pendingEbookOrder();

    await callback(ref, order, 'PAID');

    const completed = await prisma.order.findUniqueOrThrow({
      where: { id: order.id },
      include: { items: { include: { download: true } } },
    });
    expect(completed.status).toBe('completed');
    expect(completed.completedAt).not.toBeNull();
    expect(completed.items[0]?.download).toMatchObject({ count: 0, max: 5 });
    // Both moves share the transaction's timestamp, so their order isn't kept.
    const moves = await prisma.auditLog.findMany({
      where: { entity: 'order', entityId: order.id },
    });
    expect(moves.map((move) => move.after)).toHaveLength(2);
    expect(moves.map((move) => move.after)).toEqual(
      expect.arrayContaining([{ status: 'paid' }, { status: 'completed' }]),
    );
  });

  it('cancels the order on expiry and gives its stock back; a late repeat changes nothing', async () => {
    const { order, ref, poolId } = await pendingOrder();

    await callback(ref, order, 'EXPIRED');
    await callback(ref, order, 'EXPIRED');

    const cancelled = await saved(order.id);
    expect(cancelled.status).toBe('cancelled');
    expect(cancelled.payments[0]?.status).toBe('expired');
    expect(await stockOf(poolId)).toBe(5);
  });

  it('re-opens an order paid after it was cancelled, taking its stock again', async () => {
    const { order, ref, poolId } = await pendingOrder();
    await cancelUnpaidOrder(order.id);

    await callback(ref, order, 'PAID');

    const revived = await prisma.order.findUniqueOrThrow({
      where: { id: order.id },
      include: { reservations: true },
    });
    expect(revived.status).toBe('paid');
    expect(revived.cancelledAt).toBeNull();
    expect(revived.reservations[0]?.releasedAt).toBeNull();
    expect(await stockOf(poolId)).toBe(3);
  });

  it('keeps a cancelled order cancelled when its stock was sold meanwhile', async () => {
    const { order, ref, poolId } = await pendingOrder(2);
    await cancelUnpaidOrder(order.id);
    await prisma.stockPool.update({ where: { id: poolId }, data: { stock: 1 } });

    const res = await callback(ref, order, 'PAID');

    expect(res.status).toBe(200);
    const kept = await saved(order.id);
    expect(kept.status).toBe('cancelled');
    expect(kept.payments[0]?.status).toBe('paid');
    expect(await stockOf(poolId)).toBe(1);
  });

  it('ignores a callback whose amount differs from the invoice', async () => {
    const { order, ref } = await pendingOrder();

    const res = await callback(ref, { ...order, total: 1_000n }, 'PAID');

    expect(res.status).toBe(200);
    expect((await saved(order.id)).status).toBe('pending_payment');
  });
});
