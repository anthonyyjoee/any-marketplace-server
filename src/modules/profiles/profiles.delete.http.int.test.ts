import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createApp } from '@/app';
import { prisma } from '@/lib/db';
import type { SignedInUser } from '@test/factories/auth';
import { createSignedInAdmin, createSignedInUser, deleteUser } from '@test/factories/auth';
import { createPhysicalProduct, deleteTestCatalog } from '@test/factories/catalog';
import { createOrder, deleteTestOrders } from '@test/factories/orders';

const app = createApp();
let leaving: SignedInUser;
let busy: SignedInUser;
let admin: SignedInUser;
let keptOrderId: string;

async function orderOf(userId: string, status: 'completed' | 'shipped') {
  const product = await createPhysicalProduct();
  const line = { variantId: product.variants[0]?.id ?? '', productId: product.id, price: 85_000n };
  return createOrder([line], { userId, status });
}

beforeAll(async () => {
  [leaving, busy, admin] = await Promise.all([
    createSignedInUser({ name: 'Leaving' }),
    createSignedInUser({ name: 'Busy' }),
    createSignedInAdmin(),
  ]);
  await prisma.address.create({
    data: {
      userId: leaving.id,
      recipient: 'Leaving',
      phone: '+6281234567890',
      province: 'DKI JAKARTA',
      city: 'JAKARTA SELATAN',
      district: 'KEBAYORAN BARU',
      postalCode: '12110',
      line: 'Jl. Senopati 10',
      rajaongkirDestinationId: 17544,
    },
  });
  await prisma.cart.create({ data: { userId: leaving.id } });
  keptOrderId = (await orderOf(leaving.id, 'completed')).id;
  await orderOf(busy.id, 'shipped');
});

afterAll(async () => {
  await deleteTestOrders();
  await deleteTestCatalog();
  await Promise.all([deleteUser(busy.id), deleteUser(admin.id)]);
});

const deleteMe = (user?: SignedInUser) => {
  const req = request(app).delete('/api/v1/me');
  return user ? req.auth(user.accessToken, { type: 'bearer' }) : req;
};

type ErrorBody = { error: { code: string } };

describe('DELETE /api/v1/me', () => {
  it('deletes the account and keeps its orders unlinked', async () => {
    const response = await deleteMe(leaving);

    expect(response.status).toBe(204);
    const [authUsers, profile, addresses, cart, order] = await Promise.all([
      prisma.$queryRaw<unknown[]>`SELECT 1 FROM auth.users WHERE id = ${leaving.id}::uuid`,
      prisma.profile.findUnique({ where: { id: leaving.id } }),
      prisma.address.count({ where: { userId: leaving.id } }),
      prisma.cart.findUnique({ where: { userId: leaving.id } }),
      prisma.order.findUniqueOrThrow({ where: { id: keptOrderId } }),
    ]);
    expect(authUsers).toHaveLength(0);
    expect(profile).toBeNull();
    expect(addresses).toBe(0);
    expect(cart).toBeNull();
    expect(order.userId).toBeNull();
  });

  it('refuses while an order is still in progress', async () => {
    const response = await deleteMe(busy);

    expect(response.status).toBe(409);
    expect((response.body as ErrorBody).error.code).toBe('ACCOUNT_HAS_OPEN_ORDERS');
    expect(await prisma.profile.findUnique({ where: { id: busy.id } })).not.toBeNull();
  });

  it('refuses an admin', async () => {
    const response = await deleteMe(admin);

    expect(response.status).toBe(403);
    expect((response.body as ErrorBody).error.code).toBe('FORBIDDEN');
  });

  it('returns 401 without a token', async () => {
    const response = await deleteMe();

    expect(response.status).toBe(401);
    expect((response.body as ErrorBody).error.code).toBe('UNAUTHENTICATED');
  });
});
