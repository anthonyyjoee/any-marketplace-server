import type { z } from 'zod';

import { AppError } from '@/lib/errors/app-error';
import { logger } from '@/lib/logger';
import { revalidateStore, STORE_TAGS } from '@/lib/revalidate';
import { getEmail } from '@/providers/email/email';
import { getShipping } from '@/providers/shipping/shipping';

import { DEFAULT_SHIPPING_SETTINGS, DEFAULT_STORE_SETTINGS } from './settings.constants';
import type { SettingKey } from './settings.constants';
import { findSettingValue, saveSettingValue } from './settings.repository';
import { shippingSettings, storeSettings } from './settings.schemas';
import type {
  AdminShippingSettings,
  AdminStoreSettings,
  SaveStoreSettingsInput,
  ShippingSettings,
  StoreProfile,
  StoreResponse,
  StoreSettings,
} from './settings.schemas';

export type { ShippingSettings, StoreProfile, StoreSettings };

/** A stored setting, or the defaults until the admin saves it. */
async function readSetting<Schema extends z.ZodType>(
  key: SettingKey,
  schema: Schema,
  defaults: z.infer<Schema>,
): Promise<z.infer<Schema>> {
  const stored = await findSettingValue(key);
  if (stored === null) return defaults;
  const parsed = schema.safeParse(stored);
  if (parsed.success) return parsed.data;
  // Saved by an older version with other fields; the admin fixes it by saving again.
  logger.warn({ key, issues: parsed.error.issues.length }, 'stored settings are invalid');
  return defaults;
}

// ── Shipping ────────────────────────────────────────────────────────────────────────────────────

/** The store's shipping settings, or the defaults until the admin saves them. */
export function getShippingSettings(): Promise<ShippingSettings> {
  return readSetting('shipping', shippingSettings, DEFAULT_SHIPPING_SETTINGS);
}

function withAvailableCouriers(settings: ShippingSettings): AdminShippingSettings {
  return { ...settings, availableCouriers: [...getShipping().couriers] };
}

/** The shipping settings and the couriers the admin can choose from. */
export async function getShippingSettingsForAdmin(): Promise<AdminShippingSettings> {
  return withAvailableCouriers(await getShippingSettings());
}

/** Replaces the shipping settings; every courier must be one the provider can quote. */
export async function saveShippingSettings(
  input: ShippingSettings,
): Promise<AdminShippingSettings> {
  const available = new Set(getShipping().couriers.map((courier) => courier.code));
  const problems = input.couriers.flatMap((code, index) =>
    available.has(code) ? [] : [{ path: `body.couriers.${index}`, message: 'Unknown courier' }],
  );
  if (problems.length > 0) {
    throw new AppError('VALIDATION_ERROR', 400, 'Invalid shipping settings', problems);
  }
  await saveSettingValue('shipping', input);
  return withAvailableCouriers(input);
}

// ── Store ───────────────────────────────────────────────────────────────────────────────────────

/** The store profile and email sender, or the details in brand.ts until the admin saves them. */
export function getStoreSettings(): Promise<StoreSettings> {
  return readSetting('store', storeSettings, DEFAULT_STORE_SETTINGS);
}

function withSenderAddress(settings: StoreSettings): AdminStoreSettings {
  return { ...settings, senderAddress: getEmail().senderAddress };
}

/** The store settings and the address emails go from. */
export async function getStoreSettingsForAdmin(): Promise<AdminStoreSettings> {
  return withSenderAddress(await getStoreSettings());
}

/**
 * Replaces the store settings (ADM-6). Social links left out of the input keep their saved value,
 * so an admin screen that doesn't know them can't erase them.
 */
export async function saveStoreSettings(
  input: SaveStoreSettingsInput,
): Promise<AdminStoreSettings> {
  const social = input.social ?? (await getStoreSettings()).social;
  const settings: StoreSettings = { ...input, social };
  await saveSettingValue('store', settings);
  void revalidateStore(STORE_TAGS);
  return withSenderAddress(settings);
}

/** The store's name, contact details and social links, for every page of the store. */
export async function getStore(): Promise<StoreResponse> {
  const { profile, social } = await getStoreSettings();
  return { ...profile, social };
}
