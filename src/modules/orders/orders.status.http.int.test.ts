import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';

import { createApp } from '@/app';
import { prisma } from '@/lib/db';
import { createPhysicalProduct, deleteTestCatalog } from '@test/factories/catalog';
import { createOrder, deleteTestOrders } from '@test/factories/orders';

import { orderStatusToken } from './orders.status-token';

const app = createApp();

afterAll(async () => {
  await deleteTestOrders();
  await deleteTestCatalog();
});

async function orderWithPayment(status: 'pending_payment' | 'paid') {
  const product = await createPhysicalProduct();
  const line = { variantId: product.variants[0]?.id ?? '', productId: product.id, price: 85_000n };
  const order = await createOrder([line], {
    status,
    paidAt: status === 'paid' ? new Date() : null,
  });
  await prisma.payment.create({
    data: {
      orderId: order.id,
      provider: 'fake',
      providerRef: `fake-${order.number}`,
      amount: order.total,
      status: status === 'paid' ? 'paid' : 'pending',
      checkoutUrl: 'https://pay.example/inv-1',
      expiresAt: new Date('2026-12-10T03:30:00Z'),
    },
  });
  return order;
}

const status = (token: string) => request(app).get(`/api/v1/orders/status/${token}`);

describe('GET /api/v1/orders/status/:token', () => {
  it('shows an unpaid order with its payment page', async () => {
    const order = await orderWithPayment('pending_payment');

    const res = await status(orderStatusToken(order.number));

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      data: {
        number: order.number,
        status: 'pending_payment',
        total: 105_000,
        paidAt: null,
        checkoutUrl: 'https://pay.example/inv-1',
        expiresAt: '2026-12-10T03:30:00.000Z',
      },
    });
  });

  it('drops the payment page once the order is paid', async () => {
    const order = await orderWithPayment('paid');

    const res = await status(orderStatusToken(order.number));

    expect(res.body).toMatchObject({
      data: { status: 'paid', checkoutUrl: null, expiresAt: null },
    });
  });

  it('is not found for a token that isn’t valid', async () => {
    const order = await orderWithPayment('pending_payment');
    const token = orderStatusToken(order.number);
    // Changes the signature's first character; its last one has bits that decode to nothing.
    const dot = token.lastIndexOf('.');
    const forged = `${token.slice(0, dot + 1)}${token[dot + 1] === 'A' ? 'B' : 'A'}${token.slice(dot + 2)}`;

    expect((await status(forged)).status).toBe(404);
    expect((await status(orderStatusToken('INV-19990101-0001'))).status).toBe(404);
  });
});
