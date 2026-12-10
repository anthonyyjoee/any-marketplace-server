import { randomUUID } from 'node:crypto';

import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { createApp } from '@/app';
import type { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/lib/db';
import { hashCartToken, newCartToken } from '@/modules/cart/cart.cookie';
import { createFakePayment } from '@/providers/payment/fake/fake.payment';
import { setPayments } from '@/providers/payment/payment';
import { PaymentProviderError } from '@/providers/payment/payment.provider';
import { createPhysicalProduct, deleteTestCatalog } from '@test/factories/catalog';
import { deleteTestOrders, TEST_EMAIL_DOMAIN } from '@test/factories/orders';

const app = createApp();
const PATH = '/api/v1/checkout?locale=id';
const STORE = 'http://localhost:3000';
let settingsBefore: Prisma.JsonValue | undefined;

beforeAll(async () => {
  settingsBefore = (await prisma.setting.findUnique({ where: { key: 'shipping' } }))?.value;
  await prisma.setting.deleteMany({ where: { key: 'shipping' } });
});

afterEach(() => {
  setPayments(undefined);
});

afterAll(async () => {
  await deleteTestOrders();
  await prisma.cart.deleteMany({ where: { guestTokenHash: { startsWith: 'http-test-' } } });
  await deleteTestCatalog();
  if (settingsBefore) {
    await prisma.setting.create({ data: { key: 'shipping', value: settingsBefore } });
  }
});

/** A guest cart with one physical line, and the cookie that opens it. */
async function guestWithCart(stock = 5, quantity = 2) {
  const product = await createPhysicalProduct({}, { stock, price: 55_000n });
  const variant = product.variants[0];
  const token = newCartToken();
  await prisma.cart.create({
    data: {
      guestTokenHash: hashCartToken(token),
      items: { create: { variantId: variant?.id ?? '', quantity } },
    },
  });
  return {
    cookie: `cart_token=${token}`,
    poolId: variant?.stockPoolId ?? '',
    tokenHash: hashCartToken(token),
  };
}

const body = {
  contact: { email: `guest${TEST_EMAIL_DOMAIN}`, name: 'Budi', phone: '+6281234567890' },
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
  returnUrl: `${STORE}/id/checkout/return`,
};

function submit(cookie: string, key: string = randomUUID()) {
  return request(app)
    .post(PATH)
    .set('Cookie', cookie)
    .set('Origin', STORE)
    .set('Idempotency-Key', key)
    .send(body);
}

describe('POST /api/v1/checkout', () => {
  it('places the order, starts its payment and empties the cart', async () => {
    const guest = await guestWithCart();

    const response = await submit(guest.cookie);

    expect(response.status).toBe(201);
    const { data } = response.body as {
      data: { orderNumber: string; statusToken: string; checkoutUrl: string };
    };
    expect(data).toMatchObject({ status: 'pending_payment', total: 145_000 });
    // The fake payment page sends the customer straight back to the return page.
    const back = new URL(data.checkoutUrl);
    expect(`${back.origin}${back.pathname}`).toBe(`${STORE}/id/checkout/return`);
    expect(Object.fromEntries(back.searchParams)).toEqual({
      order: data.orderNumber,
      token: data.statusToken,
    });
    const order = await prisma.order.findUniqueOrThrow({
      where: { number: data.orderNumber },
      include: { payments: true },
    });
    expect(order.payments).toEqual([
      expect.objectContaining({ provider: 'fake', status: 'pending', amount: 145_000n }),
    ]);
    expect(await prisma.cart.count({ where: { guestTokenHash: guest.tokenHash } })).toBe(0);
  });

  it('returns the same order for a repeated Idempotency-Key', async () => {
    const guest = await guestWithCart();
    const key = randomUUID();

    const first = await submit(guest.cookie, key);
    const again = await submit(guest.cookie, key);

    expect(again.status).toBe(200);
    expect(again.body).toEqual(first.body);
  });

  it('cancels the order and keeps the cart and stock when the payment fails', async () => {
    const guest = await guestWithCart(5, 2);
    setPayments({
      ...createFakePayment(),
      createPayment: () => Promise.reject(new PaymentProviderError('Xendit 503', 503)),
    });

    const response = await submit(guest.cookie);

    expect(response.status).toBe(502);
    expect(response.body).toMatchObject({ error: { code: 'PAYMENT_PROVIDER_ERROR' } });
    const pool = await prisma.stockPool.findUniqueOrThrow({ where: { id: guest.poolId } });
    expect(pool.stock).toBe(5);
    expect(await prisma.cart.count({ where: { guestTokenHash: guest.tokenHash } })).toBe(1);
  });

  it('needs an Idempotency-Key and a return page of the store', async () => {
    const guest = await guestWithCart();

    const withoutKey = await request(app)
      .post(PATH)
      .set('Cookie', guest.cookie)
      .set('Origin', STORE)
      .send(body);
    const elsewhere = await submit(guest.cookie).send({
      ...body,
      returnUrl: 'https://evil.example/x',
    });

    expect(withoutKey.status).toBe(400);
    expect(withoutKey.body).toMatchObject({
      error: { details: [{ path: 'headers.idempotency-key' }] },
    });
    expect(elsewhere.status).toBe(400);
    expect(elsewhere.body).toMatchObject({ error: { details: [{ path: 'body.returnUrl' }] } });
  });

  it('is CART_EMPTY without a cart, and refuses a guest cart from another site', async () => {
    const guest = await guestWithCart();

    const noCart = await request(app).post(PATH).set('Idempotency-Key', randomUUID()).send(body);
    const crossSite = await request(app)
      .post(PATH)
      .set('Cookie', guest.cookie)
      .set('Origin', 'https://evil.example')
      .set('Idempotency-Key', randomUUID())
      .send(body);

    expect(noCart.status).toBe(409);
    expect(noCart.body).toMatchObject({ error: { code: 'CART_EMPTY' } });
    expect(crossSite.status).toBe(403);
  });
});
