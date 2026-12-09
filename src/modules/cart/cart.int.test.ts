import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createApp } from '@/app';
import { prisma } from '@/lib/db';
import { createSignedInUser, deleteUser } from '@test/factories/auth';
import type { SignedInUser } from '@test/factories/auth';
import { createPhysicalProduct, deleteTestCatalog } from '@test/factories/catalog';

import { hashCartToken, newCartToken } from './cart.cookie';
import type { CartResponse } from './cart.schemas';

const app = createApp();
const PATH = '/api/v1/cart';
let customer: SignedInUser;
let variantId: string;
const guestToken = newCartToken();

type Body<T> = { data: T };

beforeAll(async () => {
  customer = await createSignedInUser();
  const product = await createPhysicalProduct({}, { stock: 4 });
  variantId = product.variants[0]?.id ?? '';
  await prisma.cart.create({
    data: {
      guestTokenHash: hashCartToken(guestToken),
      items: { create: { variantId, quantity: 2 } },
    },
  });
  await prisma.cart.create({
    data: { userId: customer.id, items: { create: { variantId, quantity: 1 } } },
  });
});

afterAll(async () => {
  await prisma.cart.deleteMany({ where: { guestTokenHash: hashCartToken(guestToken) } });
  await deleteUser(customer.id);
  await deleteTestCatalog();
});

describe('GET /api/v1/cart', () => {
  it('is empty for a guest without a cart, and sets no cookie', async () => {
    const res = await request(app).get(PATH).expect(200);

    expect((res.body as Body<CartResponse>).data).toEqual({
      items: [],
      itemCount: 0,
      subtotal: 0,
      weightG: 0,
      hasPhysical: false,
      canCheckout: false,
    });
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  it('finds a guest’s cart by their cookie, with prices as they are now', async () => {
    const res = await request(app)
      .get(`${PATH}?locale=en`)
      .set('Cookie', `cart_token=${guestToken}`)
      .expect(200);

    const cart = (res.body as Body<CartResponse>).data;
    expect(cart.items).toHaveLength(1);
    expect(cart.items[0]).toMatchObject({
      variantId,
      name: 'Gayo Coffee',
      price: 85_000,
      quantity: 2,
      maxQuantity: 4,
      issue: null,
    });
    expect(cart).toMatchObject({ subtotal: 170_000, weightG: 500, canCheckout: true });
  });

  it('shows a signed-in customer their own cart, not the guest cart of the cookie', async () => {
    const res = await request(app)
      .get(PATH)
      .auth(customer.accessToken, { type: 'bearer' })
      .set('Cookie', `cart_token=${guestToken}`)
      .expect(200);

    expect((res.body as Body<CartResponse>).data.items[0]).toMatchObject({
      name: 'Kopi Gayo',
      quantity: 1,
    });
  });

  it('refuses an unknown language and an invalid token', async () => {
    await request(app).get(`${PATH}?locale=fr`).expect(400);
    await request(app).get(PATH).auth('not-a-token', { type: 'bearer' }).expect(401);
  });
});
