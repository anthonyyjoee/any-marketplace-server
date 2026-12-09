import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createApp } from '@/app';
import { env } from '@/config/env';
import { prisma } from '@/lib/db';
import { createSignedInUser, deleteUser } from '@test/factories/auth';
import type { SignedInUser } from '@test/factories/auth';
import {
  createDigitalProduct,
  createPhysicalProduct,
  deleteTestCatalog,
} from '@test/factories/catalog';

import { hashCartToken, newCartToken } from './cart.cookie';
import type { CartResponse } from './cart.schemas';

const app = createApp();
const MERGE = '/api/v1/cart/merge';
const ORIGIN = new URL(env.CORS_ORIGINS[0] ?? '').origin;
let customer: SignedInUser;
let coffee: string;
let ebook: string;
const guestToken = newCartToken();

type Body<T> = { data: T };

beforeAll(async () => {
  customer = await createSignedInUser();
  const [physical, digital] = await Promise.all([
    createPhysicalProduct({}, { stock: 4 }),
    createDigitalProduct(),
  ]);
  coffee = physical.variants[0]?.id ?? '';
  ebook = digital.variants[0]?.id ?? '';
  await prisma.cart.create({
    data: {
      userId: customer.id,
      items: { create: { variantId: coffee, quantity: 3 } },
    },
  });
  await prisma.cart.create({
    data: {
      guestTokenHash: hashCartToken(guestToken),
      items: {
        create: [
          { variantId: coffee, quantity: 2 },
          { variantId: ebook, quantity: 1 },
        ],
      },
    },
  });
});

afterAll(async () => {
  await prisma.cart.deleteMany({ where: { guestTokenHash: hashCartToken(guestToken) } });
  await deleteUser(customer.id);
  await deleteTestCatalog();
});

const signedIn = (test: request.Test) => test.auth(customer.accessToken, { type: 'bearer' });

describe('POST /api/v1/cart/merge', () => {
  it('moves the guest cart into the account, up to the stock, and clears the cookie', async () => {
    const res = await signedIn(request(app).post(MERGE))
      .set('Cookie', `cart_token=${guestToken}`)
      .set('Origin', ORIGIN)
      .expect(200);

    const cart = (res.body as Body<CartResponse>).data;
    expect(cart.items.map(({ variantId, quantity }) => ({ variantId, quantity }))).toEqual([
      { variantId: coffee, quantity: 4 },
      { variantId: ebook, quantity: 1 },
    ]);
    const cookies = ([] as string[]).concat(res.headers['set-cookie'] ?? []);
    expect(cookies.find((cookie) => cookie.startsWith('cart_token='))).toMatch(
      /Expires=Thu, 01 Jan 1970/,
    );
    const guest = await prisma.cart.findUnique({
      where: { guestTokenHash: hashCartToken(guestToken) },
    });
    expect(guest).toBeNull();
  });

  it('returns the account’s cart as it is without a guest cart', async () => {
    const res = await signedIn(request(app).post(MERGE)).expect(200);

    expect((res.body as Body<CartResponse>).data.items).toHaveLength(2);
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  it('needs a signed-in customer', async () => {
    await request(app).post(MERGE).expect(401);
  });
});
