import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createApp } from '@/app';
import { prisma } from '@/lib/db';
import type { SignedInUser } from '@test/factories/auth';
import { createSignedInUser, deleteUser } from '@test/factories/auth';
import { createPhysicalProduct, deleteTestCatalog } from '@test/factories/catalog';
import { createOrder, deleteTestOrders } from '@test/factories/orders';

const app = createApp();
let owner: SignedInUser;
let other: SignedInUser;

beforeAll(async () => {
  [owner, other] = await Promise.all([createSignedInUser(), createSignedInUser()]);
});

afterAll(async () => {
  await deleteTestOrders();
  await deleteTestCatalog();
  await Promise.all([deleteUser(owner.id), deleteUser(other.id)]);
});

async function orderOf(userId: string, paid: boolean) {
  const product = await createPhysicalProduct();
  const line = { variantId: product.variants[0]?.id ?? '', productId: product.id, price: 85_000n };
  return createOrder([line], {
    userId,
    status: paid ? 'paid' : 'pending_payment',
    paidAt: paid ? new Date() : null,
  });
}

const invoice = (number: string, user?: SignedInUser) => {
  const req = request(app).get(`/api/v1/me/orders/${number}/invoice`);
  return user ? req.set('authorization', `Bearer ${user.accessToken}`) : req;
};

describe('GET /api/v1/me/orders/:number/invoice', () => {
  it('sends the PDF invoice of a paid order of mine', async () => {
    const order = await orderOf(owner.id, true);

    const res = await invoice(order.number, owner).buffer(true);

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('application/pdf');
    expect(res.headers['content-disposition']).toBe(`attachment; filename="${order.number}.pdf"`);
    expect((res.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
  });

  it('is not found for another customer’s order or an unpaid one', async () => {
    const paid = await orderOf(owner.id, true);
    const unpaid = await orderOf(owner.id, false);

    const [others, pending] = await Promise.all([
      invoice(paid.number, other),
      invoice(unpaid.number, owner),
    ]);

    expect(others.status).toBe(404);
    expect(pending.status).toBe(404);
  });

  it('needs a signed-in customer', async () => {
    const order = await orderOf(owner.id, true);

    expect((await invoice(order.number)).status).toBe(401);
  });

  it('keeps orders of the database intact', async () => {
    expect(await prisma.order.count({ where: { userId: owner.id } })).toBeGreaterThan(0);
  });
});
