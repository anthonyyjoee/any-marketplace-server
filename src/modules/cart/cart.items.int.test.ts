import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createApp } from '@/app';
import { env } from '@/config/env';
import { prisma } from '@/lib/db';
import { createSignedInUser, deleteUser } from '@test/factories/auth';
import type { SignedInUser } from '@test/factories/auth';
import {
  addVariant,
  createDigitalProduct,
  createPhysicalProduct,
  deleteTestCatalog,
} from '@test/factories/catalog';

import { hashCartToken } from './cart.cookie';
import type { CartResponse } from './cart.schemas';

const app = createApp();
const ITEMS = '/api/v1/cart/items';
const ORIGIN = new URL(env.CORS_ORIGINS[0] ?? '').origin;
let customer: SignedInUser;
let coffee: string;
let ebook: string;
let draft: string;
/** Guest tokens the tests got, to delete their carts afterwards. */
const tokens: string[] = [];

type Body<T> = { data: T };
type ErrorBody = { error: { code: string; details?: unknown } };

beforeAll(async () => {
  customer = await createSignedInUser();
  const [physical, digital, hidden] = await Promise.all([
    createPhysicalProduct({}, { stock: 3 }),
    createDigitalProduct(),
    createPhysicalProduct({ status: 'draft' }),
  ]);
  coffee = physical.variants[0]?.id ?? '';
  ebook = digital.variants[0]?.id ?? '';
  draft = hidden.variants[0]?.id ?? '';
});

afterAll(async () => {
  await prisma.cart.deleteMany({ where: { guestTokenHash: { in: tokens.map(hashCartToken) } } });
  await deleteUser(customer.id);
  await deleteTestCatalog();
});

/** The cart_token the API set, kept for cleanup. */
function cartToken(res: request.Response): string {
  const cookies = ([] as string[]).concat(res.headers['set-cookie'] ?? []);
  const cookie = cookies.find((value) => value.startsWith('cart_token='));
  if (!cookie) throw new Error('No cart cookie was set');
  expect(cookie).toMatch(/HttpOnly/);
  expect(cookie).toMatch(/SameSite=Lax/);
  expect(cookie).toMatch(/Path=\/api\/v1/);
  const token = cookie.slice('cart_token='.length, cookie.indexOf(';'));
  tokens.push(token);
  return token;
}

const asGuest = (test: request.Test, token: string) =>
  test.set('Cookie', `cart_token=${token}`).set('Origin', ORIGIN);

async function newGuestCart(variantId = coffee, quantity = 1) {
  const res = await request(app).post(ITEMS).send({ variantId, quantity }).expect(200);
  return { token: cartToken(res), cart: (res.body as Body<CartResponse>).data };
}

describe('variants that share a stock pool', () => {
  it('can’t together go past the pool’s stock', async () => {
    const product = await createPhysicalProduct({}, { stock: 5 });
    const [whole] = product.variants;
    if (!whole) throw new Error('expected a variant');
    const ground = await addVariant(product.id, {
      sku: `${whole.sku}-GROUND`,
      price: 85_000n,
      weightG: 250,
      stockPoolId: whole.stockPoolId,
    });
    const { token } = await newGuestCart(whole.id, 3);

    const over = await asGuest(request(app).post(ITEMS), token)
      .send({ variantId: ground.id, quantity: 3 })
      .expect(409);
    const fits = await asGuest(request(app).post(ITEMS), token)
      .send({ variantId: ground.id, quantity: 2 })
      .expect(200);

    expect((over.body as ErrorBody).error).toMatchObject({
      code: 'OUT_OF_STOCK',
      details: { available: 2, inCart: 0 },
    });
    expect((fits.body as Body<CartResponse>).data.items).toMatchObject([
      { variantId: whole.id, quantity: 3, maxQuantity: 3, issue: null },
      { variantId: ground.id, quantity: 2, maxQuantity: 2, issue: null },
    ]);
  });
});

describe('POST /api/v1/cart/items', () => {
  it('starts a guest cart with a cookie, then adds to the same line', async () => {
    const { token, cart } = await newGuestCart(coffee, 1);
    expect(cart.items).toMatchObject([{ variantId: coffee, quantity: 1 }]);

    const res = await asGuest(request(app).post(ITEMS), token)
      .send({ variantId: coffee, quantity: 2 })
      .expect(200);

    expect((res.body as Body<CartResponse>).data.items).toMatchObject([{ quantity: 3 }]);
  });

  it('refuses more than is in stock, saying how many can be added', async () => {
    const { token } = await newGuestCart(coffee, 2);

    const res = await asGuest(request(app).post(ITEMS), token)
      .send({ variantId: coffee, quantity: 2 })
      .expect(409);

    expect(res.body as ErrorBody).toMatchObject({
      error: { code: 'OUT_OF_STOCK', details: { available: 3, inCart: 2 } },
    });
  });

  it('mixes physical and digital items in one cart (CART-3)', async () => {
    const { token } = await newGuestCart(coffee, 1);

    const res = await asGuest(request(app).post(`${ITEMS}?locale=en`), token)
      .send({ variantId: ebook })
      .expect(200);

    const cart = (res.body as Body<CartResponse>).data;
    expect(cart.items.map(({ type }) => type)).toEqual(['physical', 'digital']);
    expect(cart).toMatchObject({ hasPhysical: true, subtotal: 235_000, canCheckout: true });
  });

  it('adds to a signed-in customer’s own cart, without a cookie', async () => {
    const res = await request(app)
      .post(ITEMS)
      .auth(customer.accessToken, { type: 'bearer' })
      .send({ variantId: ebook, quantity: 2 })
      .expect(200);

    expect(res.headers['set-cookie']).toBeUndefined();
    const cart = await prisma.cart.findUnique({
      where: { userId: customer.id },
      include: { items: true },
    });
    expect(cart?.items).toMatchObject([{ variantId: ebook, quantity: 2 }]);
  });

  it('refuses what isn’t on sale, a bad quantity, and a guest change from another site', async () => {
    await request(app).post(ITEMS).send({ variantId: draft }).expect(404);
    await request(app).post(ITEMS).send({ variantId: coffee, quantity: 0 }).expect(400);
    const { token } = await newGuestCart();
    await request(app)
      .post(ITEMS)
      .set('Cookie', `cart_token=${token}`)
      .set('Origin', 'https://evil.example')
      .send({ variantId: coffee })
      .expect(403);
  });
});

describe('PATCH and DELETE /api/v1/cart/items/:id', () => {
  it('changes a quantity up to the stock, then removes the line', async () => {
    const { token, cart } = await newGuestCart(coffee, 1);
    const lineId = cart.items[0]?.id ?? '';

    const updated = await asGuest(request(app).patch(`${ITEMS}/${lineId}`), token)
      .send({ quantity: 3 })
      .expect(200);
    expect((updated.body as Body<CartResponse>).data.items[0]?.quantity).toBe(3);
    await asGuest(request(app).patch(`${ITEMS}/${lineId}`), token)
      .send({ quantity: 4 })
      .expect(409);

    const removed = await asGuest(request(app).delete(`${ITEMS}/${lineId}`), token).expect(200);
    expect((removed.body as Body<CartResponse>).data.items).toEqual([]);
    await asGuest(request(app).delete(`${ITEMS}/${lineId}`), token).expect(404);
  });

  it('can’t touch another cart’s line', async () => {
    const { cart } = await newGuestCart();
    const lineId = cart.items[0]?.id ?? '';

    await request(app)
      .patch(`${ITEMS}/${lineId}`)
      .auth(customer.accessToken, { type: 'bearer' })
      .send({ quantity: 1 })
      .expect(404);
    await request(app).delete(`${ITEMS}/${lineId}`).expect(404);
  });
});
