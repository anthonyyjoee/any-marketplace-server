import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createApp } from '@/app';
import { prisma } from '@/lib/db';
import type { SignedInUser } from '@test/factories/auth';
import { createSignedInUser, deleteUser } from '@test/factories/auth';

import { MAX_ADDRESSES } from './addresses.schemas';

const app = createApp();
let me: SignedInUser;
let other: SignedInUser;

beforeAll(async () => {
  [me, other] = await Promise.all([createSignedInUser(), createSignedInUser()]);
});

afterAll(async () => {
  await Promise.all([deleteUser(me.id), deleteUser(other.id)]);
});

const destination = {
  id: 17544,
  province: 'DKI JAKARTA',
  city: 'JAKARTA SELATAN',
  district: 'KEBAYORAN BARU',
  subdistrict: 'SELONG',
  postalCode: '12110',
};
const address = {
  recipient: 'Budi',
  phone: '+6281234567890',
  line: 'Jl. Senopati 10',
  destination,
};

const as = (user: SignedInUser | undefined, req: request.Test) =>
  user ? req.set('authorization', `Bearer ${user.accessToken}`) : req;
const list = (user?: SignedInUser) => as(user, request(app).get('/api/v1/me/addresses'));
const create = (user: SignedInUser, body: object) =>
  as(user, request(app).post('/api/v1/me/addresses')).send(body);
const update = (user: SignedInUser, id: string, body: object) =>
  as(user, request(app).patch(`/api/v1/me/addresses/${id}`)).send(body);
const remove = (user: SignedInUser, id: string) =>
  as(user, request(app).delete(`/api/v1/me/addresses/${id}`));

const idOf = (res: request.Response) => (res.body as { data: { id: string } }).data.id;
const defaults = async (userId: string) =>
  (await prisma.address.findMany({ where: { userId, isDefault: true } })).map(({ id }) => id);

describe('/api/v1/me/addresses', () => {
  it('saves addresses, the first one as the default', async () => {
    const first = await create(me, address);
    const second = await create(me, { ...address, recipient: 'Siti' });

    expect(first.status).toBe(201);
    expect(first.body).toMatchObject({ data: { ...address, isDefault: true } });
    expect(second.body).toMatchObject({ data: { recipient: 'Siti', isDefault: false } });

    const res = await list(me);
    expect(res.status).toBe(200);
    expect((res.body as { data: { id: string }[] }).data.map(({ id }) => id)).toEqual([
      idOf(first),
      idOf(second),
    ]);
  });

  it('changes only the fields sent, and moves the default', async () => {
    const saved = await create(me, address);

    const res = await update(me, idOf(saved), { line: 'Jl. Sudirman 1', isDefault: true });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      data: { recipient: 'Budi', line: 'Jl. Sudirman 1', isDefault: true, destination },
    });
    expect(await defaults(me.id)).toEqual([idOf(saved)]);
  });

  it('hands the default to the newest address left when it is deleted', async () => {
    const { id: current } = await prisma.address.findFirstOrThrow({
      where: { userId: me.id, isDefault: true },
    });
    const newest = await prisma.address.findFirstOrThrow({
      where: { userId: me.id, isDefault: false },
      orderBy: { createdAt: 'desc' },
    });

    expect((await remove(me, current)).status).toBe(204);
    expect(await defaults(me.id)).toEqual([newest.id]);
  });

  it('keeps one default when two are set at once', async () => {
    const [a, b] = await Promise.all([create(me, address), create(me, address)]);

    await Promise.all([
      update(me, idOf(a), { isDefault: true }),
      update(me, idOf(b), { isDefault: true }),
    ]);

    expect(await defaults(me.id)).toHaveLength(1);
  });

  it('refuses an address past the limit', async () => {
    const count = await prisma.address.count({ where: { userId: other.id } });
    await prisma.address.createMany({
      data: Array.from({ length: MAX_ADDRESSES - count }, () => ({
        userId: other.id,
        recipient: 'Siti',
        phone: '+6281234567890',
        line: 'Jl. Melati 2',
        rajaongkirDestinationId: 17544,
        province: 'DKI JAKARTA',
        city: 'JAKARTA SELATAN',
        district: 'KEBAYORAN BARU',
        postalCode: '12110',
      })),
    });

    const res = await create(other, address);

    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ error: { code: 'ADDRESS_BOOK_FULL' } });
  });

  it('is not found for another customer’s address', async () => {
    const mine = await create(me, address);

    const [changed, deleted] = await Promise.all([
      update(other, idOf(mine), { line: 'Jl. Lain' }),
      remove(other, idOf(mine)),
    ]);

    expect(changed.status).toBe(404);
    expect(deleted.status).toBe(404);
  });

  it('checks what is sent', async () => {
    const [badPhone, empty, extra] = await Promise.all([
      create(me, { ...address, phone: '081234567890' }),
      update(me, '00000000-0000-4000-8000-000000000000', {}),
      create(me, { ...address, userId: other.id }),
    ]);

    expect([badPhone.status, empty.status, extra.status]).toEqual([400, 400, 400]);
  });

  it('needs a signed-in customer', async () => {
    expect((await list()).status).toBe(401);
  });
});
