import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createApp } from '@/app';
import { prisma } from '@/lib/db';
import { createSignedInAdmin, createSignedInUser, deleteUser } from '@test/factories/auth';
import type { SignedInUser } from '@test/factories/auth';
import { createPhysicalProduct, deleteTestCatalog } from '@test/factories/catalog';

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

/** A physical product with two variants: 250 g (stock 10) and 500 g (stock 4). */
async function twoVariants() {
  const product = await createPhysicalProduct();
  const [small] = product.variants;
  if (!small) throw new Error('expected a variant');
  const large = await prisma.productVariant.create({
    data: {
      productId: product.id,
      sku: `${small.sku}-500`,
      price: 150_000n,
      stock: 4,
      weightG: 500,
      sort: 1,
    },
  });
  return { productId: product.id, small, large };
}

function save(productId: string, variants: object[], token = admin.accessToken) {
  return request(app)
    .put(`/api/v1/admin/products/${productId}/variants`)
    .auth(token, { type: 'bearer' })
    .send({ variants });
}

describe('PUT /admin/products/:id/variants', () => {
  it('saves several variants at once and audits price and stock', async () => {
    const { productId, small, large } = await twoVariants();

    const res = await save(productId, [
      { id: small.id, price: 90_000, compareAtPrice: 100_000, stock: 12, expectedStock: 10 },
      { id: large.id, weightG: 520, lengthCm: 20, isActive: false },
    ]);

    expect(res.status).toBe(200);
    const variants = (res.body as Body<AdminProductResponse>).data.variants;
    expect(variants).toEqual([
      expect.objectContaining({ id: small.id, price: 90_000, compareAtPrice: 100_000, stock: 12 }),
      expect.objectContaining({ id: large.id, weightG: 520, lengthCm: 20, isActive: false }),
    ]);
    const audit = await prisma.auditLog.findMany({
      where: { entityId: small.id },
      orderBy: { action: 'asc' },
    });
    expect(audit.map(({ action, actorId }) => [action, actorId])).toEqual([
      ['price.update', admin.id],
      ['stock.update', admin.id],
    ]);
  });

  it('saves nothing when one variant’s stock moved, and says which', async () => {
    const { productId, small, large } = await twoVariants();

    const res = await save(productId, [
      { id: small.id, price: 1_000, compareAtPrice: null },
      { id: large.id, stock: 9, expectedStock: 3 },
    ]);

    expect(res.status).toBe(409);
    expect((res.body as ErrorBody).error).toMatchObject({
      code: 'STOCK_CHANGED',
      details: { variants: [{ id: large.id, stock: 4 }] },
    });
    const unchanged = await prisma.productVariant.findUnique({ where: { id: small.id } });
    expect(unchanged?.price).toBe(85_000n);
  });

  it('lets two variants swap SKUs', async () => {
    const { productId, small, large } = await twoVariants();

    const res = await save(productId, [
      { id: small.id, sku: large.sku },
      { id: large.id, sku: small.sku },
    ]);

    expect(res.status).toBe(200);
    expect(
      (res.body as Body<AdminProductResponse>).data.variants.map(({ id, sku }) => [id, sku]),
    ).toEqual([
      [small.id, large.sku.toUpperCase()],
      [large.id, small.sku.toUpperCase()],
    ]);
  });

  it('refuses a stock without its expected stock, an unknown variant, and non-admins', async () => {
    const { productId, small } = await twoVariants();
    const other = await createPhysicalProduct();

    const missing = await save(productId, [{ id: small.id, stock: 3 }]);
    const foreign = await save(productId, [{ id: other.variants[0]?.id, isActive: false }]);
    const asCustomer = await save(
      productId,
      [{ id: small.id, isActive: false }],
      customer.accessToken,
    );

    expect(missing.status).toBe(400);
    expect(foreign.status).toBe(400);
    expect((foreign.body as ErrorBody).error.details).toMatchObject([
      { path: 'body.variants.0.id' },
    ]);
    expect(asCustomer.status).toBe(403);
  });
});
