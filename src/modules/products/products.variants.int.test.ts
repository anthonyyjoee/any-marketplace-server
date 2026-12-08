import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createApp } from '@/app';
import { createSignedInAdmin, createSignedInUser, deleteUser } from '@test/factories/auth';
import type { SignedInUser } from '@test/factories/auth';
import { createPhysicalProduct, deleteTestCatalog } from '@test/factories/catalog';
import { createOrder, deleteTestOrders } from '@test/factories/orders';

import type { AdminProductResponse } from './products.schemas';

const app = createApp();
const PATH = '/api/v1/admin/products';
let admin: SignedInUser;
let customer: SignedInUser;

beforeAll(async () => {
  [admin, customer] = await Promise.all([createSignedInAdmin(), createSignedInUser()]);
});

afterAll(async () => {
  await deleteTestOrders();
  await deleteTestCatalog();
  await Promise.all([deleteUser(admin.id), deleteUser(customer.id)]);
});

type Body<T> = { data: T };
type ErrorBody = { error: { code: string; details?: { path: string }[] } };

function asAdmin(test: request.Test): request.Test {
  return test.auth(admin.accessToken, { type: 'bearer' });
}

const label = (text: string) => ({ id: text, en: text });
function sizes(...values: string[]) {
  return {
    key: 'size',
    name: { id: 'Ukuran', en: 'Size' },
    values: values.map((value) => ({ key: value, label: label(value) })),
  };
}

async function putOptions(id: string, options: unknown[]): Promise<request.Response> {
  return asAdmin(request(app).put(`${PATH}/${id}/options`)).send({ options });
}

describe('PUT /admin/products/:id/options', () => {
  it('keeps the existing variant and adds one per new combination', async () => {
    const product = await createPhysicalProduct();
    const [existing] = product.variants;

    const res = await putOptions(product.id, [sizes('250g', '500g')]);
    const body = (res.body as Body<AdminProductResponse>).data;

    expect(res.status).toBe(200);
    expect(body.options).toEqual([sizes('250g', '500g')]);
    expect(body.variants).toEqual([
      expect.objectContaining({
        id: existing?.id,
        sku: existing?.sku,
        optionValues: { size: '250g' },
        stock: 10,
      }),
      expect.objectContaining({
        sku: `${product.slugEn.toUpperCase()}-500G`,
        optionValues: { size: '500g' },
        price: 85_000,
        stock: 0,
        weightG: 250,
        isActive: true,
        sort: 1,
      }),
    ]);
  });

  it('switches off a dropped variant an order refers to and deletes the others', async () => {
    const product = await createPhysicalProduct();
    const res = await putOptions(product.id, [sizes('250g', '500g', '1kg')]);
    const [, ordered, unused] = (res.body as Body<AdminProductResponse>).data.variants;
    if (!ordered || !unused) throw new Error('expected three variants');
    await createOrder([{ productId: product.id, variantId: ordered.id, price: 85_000n }]);

    const after = await putOptions(product.id, [sizes('250g')]);
    const variants = (after.body as Body<AdminProductResponse>).data.variants;

    expect(after.status).toBe(200);
    expect(variants.map(({ optionValues, isActive }) => [optionValues, isActive])).toEqual([
      [{ size: '250g' }, true],
      [{ size: '500g' }, false],
    ]);
    expect(variants.some(({ id }) => id === unused.id)).toBe(false);
  });

  it.each([
    ['repeated value keys', [sizes('250g', '250g')]],
    [
      'more than 100 combinations',
      ['a', 'b', 'c'].map((key) => ({ ...sizes('1', '2', '3', '4', '5'), key })),
    ],
    ['a key with spaces', [sizes('1 kg')]],
    ['a reserved key', [{ ...sizes('1kg'), key: 'constructor' }]],
  ])('refuses %s', async (_case, options) => {
    const product = await createPhysicalProduct();

    const res = await putOptions(product.id, options);

    expect(res.status).toBe(400);
    expect((res.body as ErrorBody).error.code).toBe('VALIDATION_ERROR');
  });

  it('is for admins only', async () => {
    const product = await createPhysicalProduct();
    const path = `${PATH}/${product.id}/options`;

    const anonymous = await request(app).put(path).send({ options: [] });
    const asCustomer = await request(app)
      .put(path)
      .auth(customer.accessToken, { type: 'bearer' })
      .send({ options: [] });

    expect(anonymous.status).toBe(401);
    expect(asCustomer.status).toBe(403);
  });
});

describe('PATCH /admin/products/:id/variants/:variantId', () => {
  it('edits the SKU, weight and switch', async () => {
    const product = await createPhysicalProduct();
    const [variant] = product.variants;

    const res = await asAdmin(
      request(app).patch(`${PATH}/${product.id}/variants/${variant?.id}`),
    ).send({ sku: `${variant?.sku}-new`, weightG: 300, isActive: false });

    expect(res.status).toBe(200);
    expect((res.body as Body<AdminProductResponse>).data.variants).toEqual([
      expect.objectContaining({
        sku: `${variant?.sku.toUpperCase()}-NEW`,
        weightG: 300,
        isActive: false,
      }),
    ]);
  });

  it('refuses a SKU another variant has, in any case', async () => {
    const [product, other] = await Promise.all([createPhysicalProduct(), createPhysicalProduct()]);

    const res = await asAdmin(
      request(app).patch(`${PATH}/${product.id}/variants/${product.variants[0]?.id}`),
    ).send({ sku: other.variants[0]?.sku.toLowerCase() });

    expect(res.status).toBe(409);
    expect((res.body as ErrorBody).error).toMatchObject({
      code: 'SKU_TAKEN',
      details: [{ path: 'body.sku' }],
    });
  });

  it('answers 404 for a variant of another product and 400 for a price', async () => {
    const [product, other] = await Promise.all([createPhysicalProduct(), createPhysicalProduct()]);
    const variantPath = (id: string, variantId = '') => `${PATH}/${id}/variants/${variantId}`;

    const foreign = await asAdmin(
      request(app).patch(variantPath(product.id, other.variants[0]?.id)),
    ).send({ isActive: false });
    const price = await asAdmin(
      request(app).patch(variantPath(product.id, product.variants[0]?.id)),
    ).send({ compareAtPrice: 99_000 });

    expect(foreign.status).toBe(404);
    expect(price.status).toBe(400);
    expect((price.body as ErrorBody).error.code).toBe('VALIDATION_ERROR');
  });
});
