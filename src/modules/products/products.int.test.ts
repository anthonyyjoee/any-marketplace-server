import { randomUUID } from 'node:crypto';

import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createApp } from '@/app';
import { createSignedInAdmin, createSignedInUser, deleteUser } from '@test/factories/auth';
import type { SignedInUser } from '@test/factories/auth';
import {
  createCategory,
  createPhysicalProduct,
  deleteTestCatalog,
  TEST_SLUG_PREFIX,
} from '@test/factories/catalog';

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
type Page<T> = { data: T[]; meta: { total: number } };
type ErrorBody = { error: { code: string; details?: { path: string }[] } };

function asAdmin(test: request.Test): request.Test {
  return test.auth(admin.accessToken, { type: 'bearer' });
}

function newProduct(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  const suffix = randomUUID().slice(0, 8);
  return {
    type: 'physical',
    name: { id: 'Kopi Flores Bajawa', en: 'Flores Bajawa Coffee' },
    slug: { id: `${TEST_SLUG_PREFIX}kopi-${suffix}`, en: `${TEST_SLUG_PREFIX}coffee-${suffix}` },
    description: { id: 'Biji kopi arabika.', en: 'Arabica beans.' },
    seo: { title: { id: 'Kopi Bajawa', en: '' } },
    variant: { sku: `test-bajawa-${suffix}`, price: 95_000, stock: 12, weightG: 250 },
    ...overrides,
  };
}

describe('admin products', () => {
  it('creates a product with its options and one variant per combination, some off sale', async () => {
    const suffix = randomUUID().slice(0, 8);
    const label = (text: string) => ({ id: text, en: text });
    const variant = (size: string, price: number, isActive?: boolean) => ({
      sku: `test-${suffix}-${size}`,
      price,
      stock: 3,
      weightG: 250,
      optionValues: { size },
      ...(isActive !== undefined && { isActive }),
    });

    const created = await asAdmin(request(app).post(PATH)).send(
      newProduct({
        variant: undefined,
        options: [
          {
            key: 'size',
            name: { id: 'Ukuran', en: 'Size' },
            values: [
              { key: '250g', label: label('250 g') },
              { key: '500g', label: label('500 g') },
            ],
          },
        ],
        variants: [variant('500g', 150_000, false), variant('250g', 85_000)],
      }),
    );
    const both = await asAdmin(request(app).post(PATH)).send(
      newProduct({
        options: [
          { key: 'size', name: label('Ukuran'), values: [{ key: 'a', label: label('A') }] },
        ],
      }),
    );

    expect(created.status).toBe(201);
    const product = (created.body as Body<AdminProductResponse>).data;
    expect(product.options.map(({ key }) => key)).toEqual(['size']);
    expect(
      product.variants.map(({ optionValues, price, isActive }) => [optionValues, price, isActive]),
    ).toEqual([
      [{ size: '250g' }, 85_000, true],
      [{ size: '500g' }, 150_000, false],
    ]);
    expect(both.status).toBe(400);
    expect((both.body as ErrorBody).error.details?.map(({ path }) => path)).toEqual([
      'body.variants',
      'body.variant',
    ]);
  });

  it('creates a product with its first variant and reads it back', async () => {
    const category = await createCategory();

    const created = await asAdmin(request(app).post(PATH)).send(
      newProduct({ categoryId: category.id }),
    );
    const product = (created.body as Body<AdminProductResponse>).data;
    const fetched = await asAdmin(request(app).get(`${PATH}/${product.id}`));

    expect(created.status).toBe(201);
    expect(product).toMatchObject({
      type: 'physical',
      status: 'draft',
      digitalDelivery: null,
      categoryId: category.id,
      seo: { title: { id: 'Kopi Bajawa', en: null } },
    });
    expect(product.variants).toEqual([
      expect.objectContaining({
        sku: expect.stringMatching(/^TEST-BAJAWA-/) as string,
        price: 95_000,
        stock: 12,
        weightG: 250,
        isActive: true,
      }),
    ]);
    expect((fetched.body as Body<AdminProductResponse>).data).toEqual(product);
  });

  it('creates a digital product without weight', async () => {
    const response = await asAdmin(request(app).post(PATH)).send(
      newProduct({ type: 'digital', digitalDelivery: 'license_key' }),
    );

    const product = (response.body as Body<AdminProductResponse>).data;
    expect(response.status).toBe(201);
    expect(product.digitalDelivery).toBe('license_key');
    expect(product.variants[0]?.weightG).toBeNull();
  });

  it('edits a product', async () => {
    const product = await createPhysicalProduct({ status: 'draft' });

    const response = await asAdmin(request(app).patch(`${PATH}/${product.id}`)).send({
      status: 'active',
      name: { id: 'Kopi Gayo Wine', en: 'Gayo Wine Coffee' },
    });

    expect(response.status).toBe(200);
    expect((response.body as Body<AdminProductResponse>).data).toMatchObject({
      status: 'active',
      name: { id: 'Kopi Gayo Wine', en: 'Gayo Wine Coffee' },
    });
  });

  it('lists, searches by name or SKU and hides archived products', async () => {
    const marker = randomUUID().slice(0, 8);
    const [visible, archived] = await Promise.all([
      createPhysicalProduct({ nameEn: `Searchable ${marker}` }),
      createPhysicalProduct({ nameEn: `Searchable ${marker}`, status: 'archived' }),
    ]);
    const sku = visible.variants[0]?.sku ?? '';

    const [byName, bySku, onlyArchived] = await Promise.all([
      asAdmin(request(app).get(PATH).query({ q: marker })),
      asAdmin(request(app).get(PATH).query({ q: sku.toLowerCase() })),
      asAdmin(request(app).get(PATH).query({ q: marker, status: 'archived' })),
    ]);

    const ids = (page: request.Response) =>
      (page.body as Page<AdminProductListItem>).data.map(({ id }) => id);
    expect(ids(byName)).toEqual([visible.id]);
    expect((byName.body as Page<AdminProductListItem>).meta.total).toBe(1);
    expect(ids(bySku)).toEqual([visible.id]);
    expect(ids(onlyArchived)).toEqual([archived.id]);
  });

  it('returns SLUG_TAKEN and SKU_TAKEN for used values', async () => {
    const existing = await createPhysicalProduct();
    const fresh = newProduct();

    const [slug, sku] = await Promise.all([
      asAdmin(request(app).post(PATH)).send({
        ...fresh,
        slug: { id: existing.slugId, en: `${TEST_SLUG_PREFIX}${randomUUID()}` },
      }),
      asAdmin(request(app).post(PATH)).send({
        ...newProduct(),
        variant: { sku: existing.variants[0]?.sku, price: 1, stock: 1, weightG: 1 },
      }),
    ]);

    expect(slug.status).toBe(409);
    expect((slug.body as ErrorBody).error).toMatchObject({
      code: 'SLUG_TAKEN',
      details: [{ path: 'body.slug.id' }],
    });
    expect(sku.status).toBe(409);
    expect((sku.body as ErrorBody).error.code).toBe('SKU_TAKEN');
  });

  it('returns VALIDATION_ERROR for a physical product without weight', async () => {
    const response = await asAdmin(request(app).post(PATH)).send(
      newProduct({ variant: { sku: `test-${randomUUID()}`, price: 1000, stock: 1 } }),
    );

    expect(response.status).toBe(400);
    expect((response.body as ErrorBody).error.details).toEqual([
      { path: 'body.variant.weightG', message: 'Physical products need a weight' },
    ]);
  });

  it('returns FORBIDDEN for customers and UNAUTHENTICATED without a token', async () => {
    const [asCustomer, asGuest] = await Promise.all([
      request(app).get(PATH).auth(customer.accessToken, { type: 'bearer' }),
      request(app).get(PATH),
    ]);

    expect(asCustomer.status).toBe(403);
    expect(asGuest.status).toBe(401);
  });
});
