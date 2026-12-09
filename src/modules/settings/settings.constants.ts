/** Rows of the `settings` table; each holds one JSON document. */
export const SETTING_KEYS = ['shipping'] as const;
export type SettingKey = (typeof SETTING_KEYS)[number];

/** Most couriers the store offers at once; each one is a service list in the checkout. */
export const MAX_COURIERS = 10;

/** Highest flat rate the admin can set, in whole rupiah; above it is surely a typo. */
export const MAX_FLAT_RATE = 5_000_000;

/** Until the admin saves shipping settings: no origin (so flat rates), the three biggest couriers. */
export const DEFAULT_SHIPPING_SETTINGS = {
  origin: null,
  couriers: ['jne', 'jnt', 'sicepat'],
  flatRates: { sameCity: 10_000, sameProvince: 20_000, elsewhere: 35_000 },
};
