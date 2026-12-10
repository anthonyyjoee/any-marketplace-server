import type { Profile } from '@/generated/prisma/client';
import { prisma } from '@/lib/db';
import { AppError } from '@/lib/errors/app-error';
import type { Locale } from '@/lib/localized';
import { listAddresses } from '@/modules/addresses/addresses.service';
import { exportMyOrders, hasOpenOrders } from '@/modules/orders/orders.customer.service';

import { toProfileResponse } from './profiles.mapper';
import {
  deleteAuthUser,
  findAdminContacts,
  findConsentedAt,
  findProfileById,
  lockProfile,
  updateProfileById,
} from './profiles.repository';
import type { AccountExport, UpdateProfileInput } from './profiles.schemas';

/** The profile the sign-up trigger created; NOT_FOUND only if the account is being deleted. */
export async function getProfile(userId: string): Promise<Profile> {
  const profile = await findProfileById(userId);
  if (!profile) throw new AppError('NOT_FOUND', 404, 'Profile not found');
  return profile;
}

/** Changes only name, phone and locale; the role is never set here. */
export async function updateProfile(userId: string, input: UpdateProfileInput): Promise<Profile> {
  await getProfile(userId);
  return updateProfileById(userId, input);
}

/** Where admin notifications go (NTF-2): every admin's email, with their language. */
export function getAdminContacts(): Promise<{ email: string; locale: Locale }[]> {
  return findAdminContacts();
}

/** A valid ISO timestamp, or null: the consent time comes from user-editable sign-up metadata. */
function toTimestamp(value: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/**
 * Everything the store holds about the user (UU PDP): profile, sign-up consent, saved addresses,
 * and orders with their items and payments, in the user's language.
 */
export async function exportAccount(
  user: { id: string; email: string | null },
  now = new Date(),
): Promise<AccountExport> {
  const profile = await getProfile(user.id);
  const [consentedAt, addresses, orders] = await Promise.all([
    findConsentedAt(user.id),
    listAddresses(user.id),
    exportMyOrders(user.id, profile.locale),
  ]);
  return {
    exportedAt: now.toISOString(),
    profile: toProfileResponse(profile, user.email),
    consent: { acceptedAt: toTimestamp(consentedAt) },
    addresses,
    orders,
  };
}

/**
 * Deletes the customer's account (UU PDP right to erasure): sign-in, profile, saved addresses and
 * cart. Orders stay for the books (tax records), no longer linked to anyone. Refused while an order
 * is still in progress, so it can be paid, shipped or refunded first, and for admins, so the store
 * is never left without one by accident.
 */
export async function deleteAccount(userId: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const profile = await lockProfile(tx, userId);
    if (!profile) throw new AppError('NOT_FOUND', 404, 'Profile not found');
    if (profile.role === 'admin') {
      throw new AppError('FORBIDDEN', 403, 'Admins cannot delete their own account');
    }
    if (await hasOpenOrders(tx, userId)) {
      throw new AppError('ACCOUNT_HAS_OPEN_ORDERS', 409, 'An order is still in progress');
    }
    await deleteAuthUser(tx, userId);
  });
}
