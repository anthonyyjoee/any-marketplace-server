import { randomUUID } from 'node:crypto';

import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createApp } from '@/app';
import { prisma } from '@/lib/db';
import {
  createCategory,
  createDigitalProduct,
  createPhysicalProduct,
  deleteTestCatalog,
} from '@test/factories/catalog';

import type { PublicProductListItem } from './products.public.schemas';

const app = createApp();
/** In every name here, so searching for it finds only this file's products. */
const TAG = `zq${randomUUID().slice(0, 6)}`;

type Page = { data: PublicProductListItem[]; meta: { total: number; totalPages: number } };

async function list(query: string): Promise<Page> {
  const res = await request(app).get(`/api/v1/products?q=${TAG}&${query}`);
  expect(res.status).toBe(200);
  return res.body as Page;
}

const names = (page: Page) => page.data.map(({ name }) => name);
let parentId: string;
let childId: string;

beforeAll(async () => {
  const parent = await createCategory();
  const child = await createCategory({ parentId: parent.id });
  [parentId, childId] = [parent.id, child.id];

  const cheap = await createPhysicalProduct(
    { nameId: `Kopi murah ${TAG}`, nameEn: `Cheap coffee ${TAG}`, categoryId: child.id },
    { price: 40_000n, compareAtPrice: 45_000n, stock: 0 },
  );
  await prisma.productVariant.createMany({
    data: [
      { productId: cheap.id, sku: `${TAG}-on`, price: 70_000n, stock: 3 },
      // Switched off: neither its price nor its stock counts.
      { productId: cheap.id, sku: `${TAG}-off`, price: 1_000n, stock: 9, isActive: false },
    ],
  });
  await createPhysicalProduct(
    { nameId: `Kopi mahal ${TAG}`, nameEn: `Dear coffee ${TAG}`, categoryId: parent.id },
    { price: 120_000n, stock: 0 },
  );
  await createDigitalProduct({ nameId: `Ebook ${TAG}`, nameEn: `Ebook ${TAG}` });
  await createDigitalProduct({
    nameId: `Kunci ${TAG}`,
    nameEn: `Keys ${TAG}`,
    digitalDelivery: 'license_key',
  });
  // Never in the store: a draft, an archived product and one with nothing on sale.
  await createPhysicalProduct({ nameId: `Draf ${TAG}`, status: 'draft' });
  await createPhysicalProduct({ nameId: `Arsip ${TAG}`, status: 'archived' });
  await createPhysicalProduct({ nameId: `Mati ${TAG}` }, { isActive: false });
});

afterAll(async () => {
  await deleteTestCatalog();
});

describe('GET /api/v1/products', () => {
  it('lists active products with a variant on sale, newest first', async () => {
    const page = await list('locale=id');

    expect(names(page)).toEqual([
      `Kunci ${TAG}`,
      `Ebook ${TAG}`,
      `Kopi mahal ${TAG}`,
      `Kopi murah ${TAG}`,
    ]);
    expect(page.meta.total).toBe(4);
  });

  it('prices and flags each product from the variants on sale', async () => {
    const page = await list('locale=en&sort=price:asc');
    const byName = new Map(page.data.map((item) => [item.name, item]));

    expect(byName.get(`Cheap coffee ${TAG}`)).toMatchObject({
      price: 40_000,
      priceMax: 70_000,
      compareAtPrice: 45_000,
      soldOut: false,
    });
    expect(byName.get(`Dear coffee ${TAG}`)).toMatchObject({ price: 120_000, soldOut: true });
    expect(byName.get(`Ebook ${TAG}`)?.soldOut).toBe(false);
    expect(byName.get(`Keys ${TAG}`)?.soldOut).toBe(true);
    expect(page.data.map(({ price }) => price)).toEqual([40_000, 120_000, 150_000, 150_000]);
  });

  it('sorts by price both ways and pages through the results', async () => {
    const descending = await list('sort=price:desc&pageSize=2');
    const second = await list('sort=price:desc&pageSize=2&page=2');

    expect(descending.data.map(({ price }) => price)).toEqual([150_000, 150_000]);
    expect(second.data.map(({ price }) => price)).toEqual([120_000, 40_000]);
    expect(descending.meta).toMatchObject({ total: 4, totalPages: 2 });
  });

  it('filters by a category with its subcategories, and by ids', async () => {
    const parent = await list(`categoryId=${parentId}`);
    const child = await list(`categoryId=${childId}`);
    const missing = await list(`categoryId=${randomUUID()}`);
    const [first] = child.data;
    const byIds = await list(`ids=${first?.id},${randomUUID()}`);

    expect(names(parent).sort()).toEqual([`Kopi mahal ${TAG}`, `Kopi murah ${TAG}`]);
    expect(names(child)).toEqual([`Kopi murah ${TAG}`]);
    expect(missing.data).toEqual([]);
    expect(names(byIds)).toEqual([`Kopi murah ${TAG}`]);
  });

  it('searches names in either language, wildcards matching only themselves', async () => {
    const english = await request(app)
      .get('/api/v1/products')
      .query({ q: `cheap coffee ${TAG}` });
    const wildcard = await request(app)
      .get('/api/v1/products')
      .query({ q: `${TAG}%` });

    expect(names(english.body as Page)).toEqual([`Kopi murah ${TAG}`]);
    expect((wildcard.body as Page).data).toEqual([]);
  });

  it('refuses an unknown sort and malformed ids', async () => {
    const sort = await request(app).get('/api/v1/products?sort=name:asc');
    const ids = await request(app).get('/api/v1/products?ids=not-an-id');

    expect(sort.status).toBe(400);
    expect(ids.status).toBe(400);
  });
});
