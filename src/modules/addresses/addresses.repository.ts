import type { Address, Prisma } from '@/generated/prisma/client';
import { prisma } from '@/lib/db';
import type { Transaction as Tx } from '@/lib/db';

export type AddressData = Omit<
  Prisma.AddressUncheckedCreateInput,
  'id' | 'userId' | 'createdAt' | 'updatedAt'
>;

/** The default first, then the newest. */
export function findAddresses(userId: string): Promise<Address[]> {
  return prisma.address.findMany({
    where: { userId },
    orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
  });
}

/**
 * Locks the customer's profile row until the transaction ends, so changes to their addresses
 * run one at a time: the count stays true, and only one address is ever the default.
 */
export async function lockAddressBook(tx: Tx, userId: string): Promise<void> {
  await tx.$queryRaw`SELECT 1 FROM profiles WHERE id = ${userId}::uuid FOR UPDATE`;
}

export function countAddresses(tx: Tx, userId: string): Promise<number> {
  return tx.address.count({ where: { userId } });
}

export function findAddress(tx: Tx, userId: string, id: string): Promise<Address | null> {
  return tx.address.findFirst({ where: { id, userId } });
}

export async function clearDefault(tx: Tx, userId: string): Promise<void> {
  await tx.address.updateMany({ where: { userId, isDefault: true }, data: { isDefault: false } });
}

export function insertAddress(tx: Tx, userId: string, data: AddressData): Promise<Address> {
  return tx.address.create({ data: { ...data, userId } });
}

export function updateAddressRow(tx: Tx, id: string, data: Partial<AddressData>): Promise<Address> {
  return tx.address.update({ where: { id }, data });
}

export async function deleteAddressRow(tx: Tx, id: string): Promise<void> {
  await tx.address.delete({ where: { id } });
}

/** Makes the newest of the customer's addresses the default, if they have any left. */
export async function promoteNewest(tx: Tx, userId: string): Promise<void> {
  const newest = await tx.address.findFirst({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    select: { id: true },
  });
  if (newest) await tx.address.update({ where: { id: newest.id }, data: { isDefault: true } });
}
