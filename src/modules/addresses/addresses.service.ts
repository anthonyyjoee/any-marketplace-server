import { prisma } from '@/lib/db';
import { AppError } from '@/lib/errors/app-error';

import { toAddressData, toAddressResponse } from './addresses.mapper';
import type { AddressData } from './addresses.repository';
import {
  clearDefault,
  countAddresses,
  deleteAddressRow,
  findAddress,
  findAddresses,
  insertAddress,
  lockAddressBook,
  promoteNewest,
  updateAddressRow,
} from './addresses.repository';
import { MAX_ADDRESSES } from './addresses.schemas';
import type { AddressResponse, CreateAddressBody, UpdateAddressBody } from './addresses.schemas';

const notFound = () => new AppError('NOT_FOUND', 404, 'Address not found');

export async function listAddresses(userId: string): Promise<AddressResponse[]> {
  return (await findAddresses(userId)).map(toAddressResponse);
}

/** Saves an address; the first one saved becomes the default. */
export async function createAddress(
  userId: string,
  { isDefault, ...fields }: CreateAddressBody,
): Promise<AddressResponse> {
  const address = await prisma.$transaction(async (tx) => {
    await lockAddressBook(tx, userId);
    const count = await countAddresses(tx, userId);
    if (count >= MAX_ADDRESSES) {
      throw new AppError('ADDRESS_BOOK_FULL', 409, 'The address book is full', {
        max: MAX_ADDRESSES,
      });
    }
    const makeDefault = isDefault || count === 0;
    if (makeDefault) await clearDefault(tx, userId);
    return insertAddress(tx, userId, {
      ...(toAddressData(fields) as AddressData),
      isDefault: makeDefault,
    });
  });
  return toAddressResponse(address);
}

export async function updateAddress(
  userId: string,
  id: string,
  { isDefault, ...fields }: UpdateAddressBody,
): Promise<AddressResponse> {
  const address = await prisma.$transaction(async (tx) => {
    await lockAddressBook(tx, userId);
    if (!(await findAddress(tx, userId, id))) throw notFound();
    if (isDefault) await clearDefault(tx, userId);
    return updateAddressRow(tx, id, { ...toAddressData(fields), ...(isDefault && { isDefault }) });
  });
  return toAddressResponse(address);
}

/** Deletes an address; when it was the default, the newest one left takes its place. */
export async function deleteAddress(userId: string, id: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await lockAddressBook(tx, userId);
    const address = await findAddress(tx, userId, id);
    if (!address) throw notFound();
    await deleteAddressRow(tx, id);
    if (address.isDefault) await promoteNewest(tx, userId);
  });
}
