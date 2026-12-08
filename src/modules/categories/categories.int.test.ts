import { randomUUID } from 'node:crypto';

import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createApp } from '@/app';
import { prisma } from '@/lib/db';
import { createSignedInAdmin, createSignedInUser, deleteUser } from '@test/factories/auth';
import type { SignedInUser } from '@test/factories/auth';
import {
  createCategory,
  createPhysicalProduct,
  deleteTestCatalog,
  TEST_SLUG_PREFIX,
} from '@test/factories/catalog';

import type { AdminCategoryResponse } from './categories.schemas';

const app = createApp();
const PATH = '/api/v1/admin/categories';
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

function asAdmin(test: request.Test): request.Test {
  return test.auth(admin.accessToken, { type: 'bearer' });
}

function testSlugs(): { id: string; en: string } {
  const suffix = randomUUID().slice(0, 8);
  return { id: `${TEST_SLUG_PREFIX}teh-${suffix}`, en: `${TEST_SLUG_PREFIX}tea-${suffix}` };
}

describe('admin categories', () => {
  it('creates, reads, edits and deletes a category', async () => {
    const slug = testSlugs();

    const created = await asAdmin(request(app).post(PATH)).send({
      name: { id: ' Teh ', en: 'Tea' },
      slug: { id: slug.id.toUpperCase(), en: slug.en },
    });
    const category = (created.body as Body<AdminCategoryResponse>).data;
    const fetched = await asAdmin(request(app).get(`${PATH}/${category.id}`));
    const edited = await asAdmin(request(app).patch(`${PATH}/${category.id}`)).send({
      name: { id: 'Teh Premium', en: 'Premium Tea' },
    });
    const deleted = await asAdmin(request(app).delete(`${PATH}/${category.id}`));
    const gone = await asAdmin(request(app).get(`${PATH}/${category.id}`));

    expect(created.status).toBe(201);
    expect(category).toMatchObject({
      parentId: null,
      name: { id: 'Teh', en: 'Tea' },
      slug,
      productCount: 0,
      childCount: 0,
    });
    expect((fetched.body as Body<AdminCategoryResponse>).data.id).toBe(category.id);
    expect((edited.body as Body<AdminCategoryResponse>).data.name).toEqual({
      id: 'Teh Premium',
      en: 'Premium Tea',
    });
    expect(deleted.status).toBe(204);
    expect(gone.status).toBe(404);
  });

  it('lists categories with their product counts', async () => {
    const category = await createCategory();
    await createPhysicalProduct({ categoryId: category.id });

    const response = await asAdmin(request(app).get(PATH));

    const listed = (response.body as Body<AdminCategoryResponse[]>).data.find(
      ({ id }) => id === category.id,
    );
    expect(response.status).toBe(200);
    expect(listed?.productCount).toBe(1);
  });

  it('reorders the categories of one parent', async () => {
    const parent = await createCategory();
    const [first, second] = await Promise.all([
      createCategory({ parentId: parent.id, sort: 0 }),
      createCategory({ parentId: parent.id, sort: 1 }),
    ]);

    const response = await asAdmin(request(app).put(`${PATH}/order`)).send({
      parentId: parent.id,
      ids: [second.id, first.id],
    });

    expect(response.status).toBe(200);
    const children = await prisma.category.findMany({
      where: { parentId: parent.id },
      orderBy: { sort: 'asc' },
    });
    expect(children.map(({ id }) => id)).toEqual([second.id, first.id]);
  });

  it('returns SLUG_TAKEN when another category has the slug', async () => {
    const existing = await createCategory();

    const response = await asAdmin(request(app).post(PATH)).send({
      name: { id: 'Teh', en: 'Tea' },
      slug: { id: existing.slugId, en: testSlugs().en },
    });

    expect(response.status).toBe(409);
    expect((response.body as ErrorBody).error).toMatchObject({
      code: 'SLUG_TAKEN',
      details: [{ path: 'body.slug.id' }],
    });
  });

  it('returns CATEGORY_IN_USE when deleting a category with products', async () => {
    const category = await createCategory();
    await createPhysicalProduct({ categoryId: category.id });

    const response = await asAdmin(request(app).delete(`${PATH}/${category.id}`));

    expect(response.status).toBe(409);
    expect((response.body as ErrorBody).error.code).toBe('CATEGORY_IN_USE');
  });

  it('returns VALIDATION_ERROR for a slug that is not URL-safe', async () => {
    const response = await asAdmin(request(app).post(PATH)).send({
      name: { id: 'Teh', en: 'Tea' },
      slug: { id: 'teh hijau', en: 'green-tea' },
    });

    expect(response.status).toBe(400);
    expect((response.body as ErrorBody).error.code).toBe('VALIDATION_ERROR');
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
