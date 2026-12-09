import { randomUUID } from 'node:crypto';

import { afterAll, describe, expect, it } from 'vitest';

import { createAuthUser, deleteAuthUser } from '@test/factories/users';

import { prisma } from './db';

const userIds: string[] = [];
const eventIds: string[] = [];

afterAll(async () => {
  await prisma.webhookEvent.deleteMany({ where: { eventId: { in: eventIds } } });
  for (const id of userIds) await deleteAuthUser(id);
  await prisma.$disconnect();
});

function address(userId: string, isDefault: boolean) {
  return {
    userId,
    recipient: 'Budi Santoso',
    phone: '+6281234567890',
    province: 'DKI Jakarta',
    city: 'Jakarta Selatan',
    district: 'Kebayoran Baru',
    subdistrict: 'Selong',
    postalCode: '12110',
    line: 'Jl. Senopati No. 1',
    rajaongkirDestinationId: 17544,
    isDefault,
  };
}

describe('operational constraints', () => {
  it('allows one default address per customer', async () => {
    const userId = await createAuthUser();
    userIds.push(userId);
    await prisma.address.create({ data: address(userId, true) });
    await prisma.address.create({ data: address(userId, false) });

    await expect(prisma.address.create({ data: address(userId, true) })).rejects.toThrow(
      /addresses_one_default_per_user/,
    );
  });

  it('records a provider event only once', async () => {
    const eventId = `test-${randomUUID()}`;
    eventIds.push(eventId);
    await prisma.webhookEvent.create({ data: { provider: 'xendit', eventId } });

    await expect(
      prisma.webhookEvent.create({ data: { provider: 'xendit', eventId } }),
    ).rejects.toThrow(/Unique constraint/);
  });

  it("removes a customer's addresses with their account", async () => {
    const userId = await createAuthUser();
    await prisma.address.create({ data: address(userId, true) });

    await deleteAuthUser(userId);

    expect(await prisma.address.count({ where: { userId } })).toBe(0);
  });
});
