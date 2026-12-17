import { brand } from '@/config/brand';

/** Rows of the `settings` table; each holds one JSON document. */
export const SETTING_KEYS = ['shipping', 'store'] as const;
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

/** No profile on any social network: the store shows no social links. */
export const NO_SOCIAL_LINKS = {
  instagram: null,
  tiktok: null,
  facebook: null,
  youtube: null,
};

/** Until the admin saves the store settings: the details in src/config/brand.ts. */
export const DEFAULT_STORE_SETTINGS = {
  profile: {
    name: brand.name,
    email: brand.contact.email,
    whatsapp: brand.contact.whatsapp,
    address: brand.contact.address,
  },
  social: NO_SOCIAL_LINKS,
  emailSender: { name: brand.name, replyTo: null },
};

/** Characters a sender name can't hold: they would break the email's From header. */
export const SENDER_NAME_FORBIDDEN = /["<>\\\r\n]/;
