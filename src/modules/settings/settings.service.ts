import { AppError } from '@/lib/errors/app-error';
import { logger } from '@/lib/logger';
import { getShipping } from '@/providers/shipping/shipping';

import { DEFAULT_SHIPPING_SETTINGS } from './settings.constants';
import { findSettingValue, saveSettingValue } from './settings.repository';
import { shippingSettings } from './settings.schemas';
import type { AdminShippingSettings, ShippingSettings } from './settings.schemas';

export type { ShippingSettings };

/** The store's shipping settings, or the defaults until the admin saves them. */
export async function getShippingSettings(): Promise<ShippingSettings> {
  const stored = await findSettingValue('shipping');
  if (stored === null) return DEFAULT_SHIPPING_SETTINGS;
  const parsed = shippingSettings.safeParse(stored);
  if (parsed.success) return parsed.data;
  // Saved by an older version with other fields; the admin fixes it by saving again.
  logger.warn({ issues: parsed.error.issues.length }, 'stored shipping settings are invalid');
  return DEFAULT_SHIPPING_SETTINGS;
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
