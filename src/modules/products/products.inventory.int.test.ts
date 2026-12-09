import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createApp } from '@/app';
import { prisma } from '@/lib/db';
import { createSignedInAdmin, createSignedInUser, deleteUser } from '@test/factories/auth';
import type { SignedInUser } from '@test/factories/auth';
import {
  createDigitalProduct,
  createPhysicalProduct,
  deleteTestCatalog,
} from '@test/factories/catalog';

import type { AdminProductResponse } from './products.schemas';

const app = createApp();
let admin: SignedInUser;
let customer: SignedInUser;

beforeAll(async () => {
  [admin, customer] = await Promise.all([createSignedInAdmin(), createSignedInUser()]);
});

afterAll(async () => {
  await deleteTestCatalog();
  await Promise.all([deleteUser(admin.id), deleteUser(customer.id)]);
});

type Body<T> = { data: T };
type ErrorBody = { error: { code: string; details?: unknown } };

async function physicalVariant(): Promise<{ productId: string; variantId: string }> {
  const product = await createPhysicalProduct();
  const [variant] = product.variants;
  if (!variant) throw new Error('expected a variant');
  return { productId: product.id, variantId: variant.id };
}

function put(
  kind: 'price' | 'stock',
  { productId, variantId }: { productId: string; variantId: string },
  body: object,
  token = admin.accessToken,
) {
  return request(app)
    .put(`/api/v1/admin/products/${productId}/variants/${variantId}/${kind}`)
    .auth(token, { type: 'bearer' })
    .send(body);
}

function auditOf(variantId: string) {
  return prisma.auditLog.findMany({
    where: { entityId: variantId },
    orderBy: { createdAt: 'asc' },
  });
}

describe('PUT /admin/products/:id/variants/:variantId/price', () => {
  it('sets the prices and records who changed them from what', async () => {
    const ref = await physicalVariant();

    const res = await put('price', ref, { price: 90_000, compareAtPrice: 100_000 });
    const again = await put('price', ref, { price: 90_000, compareAtPrice: 100_000 });

    expect(res.status).toBe(200);
    expect(again.status).toBe(200);
    expect((res.body as Body<AdminProductResponse>).data.variants[0]).toMatchObject({
      price: 90_000,
      compareAtPrice: 100_000,
    });
    expect(await auditOf(ref.variantId)).toEqual([
      expect.objectContaining({
        actorId: admin.id,
        entity: 'product_variant',
        action: 'price.update',
        before: { price: 85_000, compareAtPrice: null },
        after: { price: 90_000, compareAtPrice: 100_000 },
      }),
    ]);
  });

  it('refuses a compare-at price below the price, and non-admins', async () => {
    const ref = await physicalVariant();

    const low = await put('price', ref, { price: 90_000, compareAtPrice: 80_000 });
    const asCustomer = await put(
      'price',
      ref,
      { price: 1, compareAtPrice: null },
      customer.accessToken,
    );

    expect(low.status).toBe(400);
    expect(asCustomer.status).toBe(403);
    expect(await auditOf(ref.variantId)).toEqual([]);
  });
});

describe('PUT /admin/products/:id/variants/:variantId/stock', () => {
  it('sets the stock when it is still what the admin saw, and records it', async () => {
    const ref = await physicalVariant();

    const res = await put('stock', ref, { stock: 25, expectedStock: 10 });

    expect(res.status).toBe(200);
    expect((res.body as Body<AdminProductResponse>).data.variants[0]?.stock).toBe(25);
    expect(await auditOf(ref.variantId)).toEqual([
      expect.objectContaining({
        actorId: admin.id,
        action: 'stock.update',
        before: { stock: 10 },
        after: { stock: 25 },
      }),
    ]);
  });

  it('refuses a stale expected stock with the current one, changing nothing', async () => {
    const ref = await physicalVariant();

    const res = await put('stock', ref, { stock: 5, expectedStock: 9 });
    const variant = await prisma.productVariant.findUnique({
      where: { id: ref.variantId },
      include: { stockPool: true },
    });

    expect(res.status).toBe(409);
    expect((res.body as ErrorBody).error).toMatchObject({
      code: 'STOCK_CHANGED',
      details: { stock: 10 },
    });
    expect(variant?.stockPool.stock).toBe(10);
    expect(await auditOf(ref.variantId)).toEqual([]);
  });

  it('refuses a digital product and a negative stock', async () => {
    const digital = await createDigitalProduct();
    const ref = await physicalVariant();

    const digitalRes = await put(
      'stock',
      { productId: digital.id, variantId: digital.variants[0]?.id ?? '' },
      { stock: 5, expectedStock: 0 },
    );
    const negative = await put('stock', ref, { stock: -1, expectedStock: 10 });

    expect(digitalRes.status).toBe(400);
    expect(negative.status).toBe(400);
  });
});
