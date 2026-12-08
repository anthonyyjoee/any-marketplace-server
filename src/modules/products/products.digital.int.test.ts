import { randomUUID } from 'node:crypto';

import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createApp } from '@/app';
import { prisma } from '@/lib/db';
import { getStorage } from '@/providers/storage/storage';
import { createSignedInAdmin, createSignedInUser, deleteUser } from '@test/factories/auth';
import type { SignedInUser } from '@test/factories/auth';
import {
  createDigitalProduct,
  createPhysicalProduct,
  deleteTestCatalog,
} from '@test/factories/catalog';

import type { KeyImportResponse } from './products.digital.schemas';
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

const productPath = (id: string) => `/api/v1/admin/products/${id}`;

async function uploadPdf(): Promise<string> {
  const res = await asAdmin(request(app).post('/api/v1/admin/uploads'))
    .field('kind', 'digital-file')
    .attach('file', Buffer.from('%PDF-1.7 recipes'), {
      filename: 'resep.pdf',
      contentType: 'application/pdf',
    });
  return (res.body as Body<{ storageKey: string }>).data.storageKey;
}

describe('digital files', () => {
  it('adds an uploaded file and removes it, deleting it from storage', async () => {
    const product = await createDigitalProduct();
    const storageKey = await uploadPdf();

    const added = await asAdmin(request(app).post(`${productPath(product.id)}/files`)).send({
      storageKey,
      filename: 'Resep-Nusantara.pdf',
    });
    const [file] = (added.body as Body<AdminProductResponse>).data.digitalFiles;
    const removed = await asAdmin(
      request(app).delete(`${productPath(product.id)}/files/${file?.id}`),
    );
    const after = await asAdmin(request(app).get(productPath(product.id)));

    expect(added.status).toBe(201);
    expect(file).toMatchObject({ filename: 'Resep-Nusantara.pdf', sizeBytes: 16 });
    expect(removed.status).toBe(204);
    expect((after.body as Body<AdminProductResponse>).data.digitalFiles).toEqual([]);
    expect(await getStorage().stat('private', storageKey)).toBeUndefined();
  });

  it('refuses a key that was never uploaded and a physical product', async () => {
    const [digital, physical] = await Promise.all([
      createDigitalProduct(),
      createPhysicalProduct(),
    ]);
    const body = { storageKey: `files/${randomUUID()}`, filename: 'a.pdf' };

    const missing = await asAdmin(request(app).post(`${productPath(digital.id)}/files`)).send(body);
    const wrongType = await asAdmin(request(app).post(`${productPath(physical.id)}/files`)).send(
      body,
    );

    expect(missing.status).toBe(400);
    expect((missing.body as ErrorBody).error.details).toEqual([
      expect.objectContaining({ path: 'body.storageKey' }),
    ]);
    expect(wrongType.status).toBe(400);
  });
});

describe('license keys', () => {
  it('imports each key once, stored encrypted, and counts the pool', async () => {
    const product = await createDigitalProduct({ digitalDelivery: 'license_key' });
    const [first, second, third] = [1, 2, 3].map((n) => `KEY-${n}-${randomUUID()}`);
    const path = `${productPath(product.id)}/license-keys`;

    const res = await asAdmin(request(app).post(path)).send({ keys: [first, second, first] });
    const again = await asAdmin(request(app).post(path)).send({ keys: [second, third] });
    const fetched = await asAdmin(request(app).get(productPath(product.id)));
    const stored = await prisma.licenseKey.findMany({ where: { productId: product.id } });

    expect(res.status).toBe(201);
    expect((res.body as Body<KeyImportResponse>).data).toEqual({
      added: 2,
      skipped: 1,
      available: 2,
      low: true,
    });
    expect((again.body as Body<KeyImportResponse>).data).toMatchObject({ added: 1, skipped: 1 });
    expect((fetched.body as Body<AdminProductResponse>).data.licenseKeys).toEqual({
      available: 3,
      low: true,
    });
    expect(stored).toHaveLength(3);
    expect(stored.some(({ keyEncrypted }) => keyEncrypted.includes(first ?? ''))).toBe(false);
  });

  it('refuses a file product and non-admins', async () => {
    const product = await createDigitalProduct();
    const path = `${productPath(product.id)}/license-keys`;

    const wrongType = await asAdmin(request(app).post(path)).send({ keys: ['K'] });
    const asCustomer = await request(app)
      .post(path)
      .auth(customer.accessToken, { type: 'bearer' })
      .send({ keys: ['K'] });

    expect(wrongType.status).toBe(400);
    expect(asCustomer.status).toBe(403);
  });
});
