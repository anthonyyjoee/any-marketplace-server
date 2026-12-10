import { randomUUID } from 'node:crypto';

import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createApp } from '@/app';
import { createSignedInAdmin, createSignedInUser, deleteUser } from '@test/factories/auth';
import type { SignedInUser } from '@test/factories/auth';
import { createPhysicalProduct, deleteTestCatalog } from '@test/factories/catalog';

import type { AdminProductListItem, AdminProductResponse } from './products.schemas';

const app = createApp();
const PATH = '/api/v1/admin/products';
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

function asAdmin(test: request.Test): request.Test {
  return test.auth(admin.accessToken, { type: 'bearer' });
}

async function listIds(query: string): Promise<string[]> {
  const res = await asAdmin(request(app).get(`${PATH}?${query}&pageSize=100`));
  return (res.body as Body<AdminProductListItem[]>).data.map(({ id }) => id);
}

describe('POST /admin/products/:id/archive', () => {
  it('hides the product from the default list until its status is set back', async () => {
    const product = await createPhysicalProduct({ nameEn: `Archive ${randomUUID()}` });
    const q = `q=${encodeURIComponent(product.nameEn)}`;

    const archived = await asAdmin(request(app).post(`${PATH}/${product.id}/archive`));
    const hidden = await listIds(q);
    const asked = await listIds(`${q}&status=archived`);
    await asAdmin(request(app).patch(`${PATH}/${product.id}`)).send({ status: 'draft' });
    const restored = await listIds(q);

    expect(archived.status).toBe(200);
    expect((archived.body as Body<AdminProductResponse>).data.status).toBe('archived');
    expect(hidden).toEqual([]);
    expect(asked).toEqual([product.id]);
    expect(restored).toEqual([product.id]);
  });
});

describe('POST /admin/products/:id/duplicate', () => {
  it('creates a draft copy with options, variants and images, without stock', async () => {
    const product = await createPhysicalProduct();
    await asAdmin(request(app).put(`${PATH}/${product.id}/options`)).send({
      options: [
        {
          key: 'size',
          name: { id: 'Ukuran', en: 'Size' },
          values: ['250g', '500g'].map((key) => ({ key, label: { id: key, en: key } })),
        },
      ],
    });
    await asAdmin(request(app).post(`${PATH}/${product.id}/images`)).send({
      uploadId: randomUUID(),
    });
    const source = (
      (await asAdmin(request(app).get(`${PATH}/${product.id}`))).body as Body<AdminProductResponse>
    ).data;

    const res = await asAdmin(request(app).post(`${PATH}/${product.id}/duplicate`));
    const copy = (res.body as Body<AdminProductResponse>).data;

    expect(res.status).toBe(201);
    expect(copy.id).not.toBe(product.id);
    expect(copy).toMatchObject({
      status: 'draft',
      name: { id: 'Kopi Gayo (salinan)', en: 'Gayo Coffee (copy)' },
      slug: { id: `${product.slugId}-salinan`, en: `${product.slugEn}-copy` },
      options: source.options,
    });
    expect(copy.images.map(({ url }) => url)).toEqual(source.images.map(({ url }) => url));
    expect(
      copy.variants.map(({ sku, optionValues, stock }) => ({ sku, optionValues, stock })),
    ).toEqual(
      source.variants.map(({ sku, optionValues }) => ({
        sku: `${sku.toUpperCase()}-COPY`,
        optionValues,
        stock: 0,
      })),
    );
  });

  it('is for admins only and answers 404 for a missing product', async () => {
    const product = await createPhysicalProduct();

    const asCustomer = await request(app)
      .post(`${PATH}/${product.id}/duplicate`)
      .auth(customer.accessToken, { type: 'bearer' });
    const missing = await asAdmin(request(app).post(`${PATH}/${randomUUID()}/duplicate`));

    expect(asCustomer.status).toBe(403);
    expect(missing.status).toBe(404);
  });
});

describe('POST /admin/products/archive', () => {
  it('archives several products, reporting each', async () => {
    const [first, second] = await Promise.all([createPhysicalProduct(), createPhysicalProduct()]);
    await asAdmin(request(app).post(`${PATH}/${second.id}/archive`));
    const missing = randomUUID();

    const res = await asAdmin(request(app).post(`${PATH}/archive`)).send({
      ids: [first.id, second.id, missing],
    });

    expect(res.status).toBe(200);
    expect((res.body as Body<{ results: unknown[] }>).data.results).toEqual([
      { id: first.id, result: 'archived' },
      { id: second.id, result: 'already_archived' },
      { id: missing, result: 'not_found' },
    ]);
    const firstNow = await asAdmin(request(app).get(`${PATH}/${first.id}`));
    expect((firstNow.body as Body<AdminProductResponse>).data.status).toBe('archived');
  });

  it('rejects an empty, repeated or oversized list, and customers', async () => {
    const id = randomUUID();
    const send = (ids: string[], user: SignedInUser = admin) =>
      request(app).post(`${PATH}/archive`).auth(user.accessToken, { type: 'bearer' }).send({ ids });

    expect((await send([])).status).toBe(400);
    expect((await send([id, id])).status).toBe(400);
    expect((await send(Array.from({ length: 51 }, () => randomUUID()))).status).toBe(400);
    expect((await send([id], customer)).status).toBe(403);
  });
});
