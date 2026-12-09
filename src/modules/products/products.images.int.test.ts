import { randomUUID } from 'node:crypto';

import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createApp } from '@/app';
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
type ErrorBody = { error: { code: string; details?: { path: string }[] } };

function asAdmin(test: request.Test): request.Test {
  return test.auth(admin.accessToken, { type: 'bearer' });
}

const imagesPath = (productId: string) => `/api/v1/admin/products/${productId}/images`;

async function addImage(productId: string, alt?: { id: string; en: string }) {
  const res = await asAdmin(request(app).post(imagesPath(productId))).send({
    uploadId: randomUUID(),
    ...(alt && { alt }),
  });
  return { res, product: (res.body as Body<AdminProductResponse>).data };
}

describe('admin product images', () => {
  it('adds images in order, edits alt text, reorders and removes them', async () => {
    const { id } = await createPhysicalProduct();

    const added = await addImage(id, { id: 'Biji kopi', en: 'Coffee beans' });
    const { product } = await addImage(id);
    const [main, extra] = product.images;
    if (!main || !extra) throw new Error('expected two images');

    expect(added.res.status).toBe(201);
    expect(main).toMatchObject({ alt: { id: 'Biji kopi', en: 'Coffee beans' }, sort: 0 });
    expect(main.url).toMatch(/\/uploads\/[0-9a-f-]{36}$/);
    expect(extra).toMatchObject({ alt: { id: '', en: '' }, sort: 1 });

    const edited = await asAdmin(request(app).patch(`${imagesPath(id)}/${extra.id}`)).send({
      alt: { id: 'Kemasan', en: 'Packaging' },
    });
    const reordered = await asAdmin(request(app).put(`${imagesPath(id)}/order`)).send({
      ids: [extra.id, main.id],
    });
    const removed = await asAdmin(request(app).delete(`${imagesPath(id)}/${main.id}`));
    const after = await asAdmin(request(app).get(`/api/v1/admin/products/${id}`));

    expect(edited.status).toBe(200);
    expect(reordered.status).toBe(200);
    expect((reordered.body as Body<AdminProductResponse>).data.images.map((i) => i.id)).toEqual([
      extra.id,
      main.id,
    ]);
    expect(removed.status).toBe(204);
    expect((after.body as Body<AdminProductResponse>).data.images).toEqual([
      { ...extra, alt: { id: 'Kemasan', en: 'Packaging' }, sort: 0 },
    ]);
  });

  it('refuses a reorder that leaves an image out, and an image of another product', async () => {
    const [product, other] = await Promise.all([createPhysicalProduct(), createPhysicalProduct()]);
    await addImage(product.id);
    const { product: withTwo } = await addImage(product.id);
    const { product: otherWithOne } = await addImage(other.id);

    const partial = await asAdmin(request(app).put(`${imagesPath(product.id)}/order`)).send({
      ids: [withTwo.images[0]?.id],
    });
    const foreign = await asAdmin(
      request(app).delete(`${imagesPath(product.id)}/${otherWithOne.images[0]?.id}`),
    );

    expect(partial.status).toBe(400);
    expect((partial.body as ErrorBody).error.details).toEqual([
      expect.objectContaining({ path: 'body.ids' }),
    ]);
    expect(foreign.status).toBe(404);
  });

  it('links images to option values, shows the links in the store and drops gone ones', async () => {
    const product = await createPhysicalProduct();
    const roast = (...values: string[]) => ({
      key: 'roast',
      name: { id: 'Sangrai', en: 'Roast' },
      values: values.map((key) => ({ key, label: { id: key, en: key } })),
    });
    const putRoast = (...values: string[]) =>
      asAdmin(request(app).put(`/api/v1/admin/products/${product.id}/options`)).send({
        options: [roast(...values)],
      });
    await putRoast('dark', 'light');
    await addImage(product.id);
    const { product: withTwo } = await addImage(product.id);
    const [main, extra] = withTwo.images;
    if (!main || !extra) throw new Error('expected two images');
    const link = (imageId: string, option: unknown) =>
      asAdmin(request(app).patch(`${imagesPath(product.id)}/${imageId}`)).send({ option });

    const linked = await link(extra.id, { key: 'roast', value: 'light' });
    const unknown = await link(main.id, { key: 'roast', value: 'medium' });
    const store = await request(app).get(`/api/v1/products/${product.slugEn}?locale=en`);

    expect(linked.status).toBe(200);
    expect((linked.body as Body<AdminProductResponse>).data.images[1]?.option).toEqual({
      key: 'roast',
      value: 'light',
    });
    expect(unknown.status).toBe(400);
    expect((unknown.body as ErrorBody).error.details?.[0]?.path).toBe('body.option');
    const gallery = (store.body as Body<{ images: { option: unknown }[] }>).data.images;
    expect(gallery.map(({ option }) => option)).toEqual([null, { key: 'roast', value: 'light' }]);

    const dropped = await putRoast('dark', 'medium');

    expect(dropped.status).toBe(200);
    expect(
      (dropped.body as Body<AdminProductResponse>).data.images.map(({ option }) => option),
    ).toEqual([null, null]);
  });

  it('validates the body and is for admins only', async () => {
    const { id } = await createPhysicalProduct();

    const notUuid = await asAdmin(request(app).post(imagesPath(id))).send({ uploadId: 'x' });
    const anonymous = await request(app).post(imagesPath(id)).send({ uploadId: randomUUID() });
    const asCustomer = await request(app)
      .post(imagesPath(id))
      .auth(customer.accessToken, { type: 'bearer' })
      .send({ uploadId: randomUUID() });

    expect(notUuid.status).toBe(400);
    expect((notUuid.body as ErrorBody).error.code).toBe('VALIDATION_ERROR');
    expect(anonymous.status).toBe(401);
    expect(asCustomer.status).toBe(403);
  });
});
