import { z } from 'zod';

import { bearerAuth, dataResponse, errorResponses, registry } from '@/openapi/registry';

import {
  MAX_COURIERS,
  MAX_FLAT_RATE,
  NO_SOCIAL_LINKS,
  SENDER_NAME_FORBIDDEN,
} from './settings.constants';

// ── Shipping ────────────────────────────────────────────────────────────────────────────────────

const place = (maxLength: number) => z.string().trim().min(1).max(maxLength);
const flatRate = z.number().int().min(0).max(MAX_FLAT_RATE);

export const shippingOrigin = registry.register(
  'ShippingOrigin',
  z
    .object({
      id: z.number().int().positive().describe('RajaOngkir destination id'),
      label: place(200),
      province: place(100),
      city: place(100),
    })
    .strict()
    .describe('Where parcels are sent from: one result of `GET /api/v1/shipping/destinations`'),
);

const shippingSettingsShape = {
  origin: shippingOrigin
    .nullable()
    .describe('Null until the admin sets it; checkout charges flat rates until then'),
  couriers: z
    .array(z.string().trim().min(1).max(20))
    .min(1)
    .max(MAX_COURIERS)
    .refine((codes) => new Set(codes).size === codes.length, 'List each courier once')
    .describe('Codes of the couriers offered at checkout, from `availableCouriers`'),
  flatRates: z
    .object({ sameCity: flatRate, sameProvince: flatRate, elsewhere: flatRate })
    .strict()
    .describe('Whole rupiah per order, charged when live rates are unavailable'),
};

export const shippingSettings = z.object(shippingSettingsShape).strict();
export type ShippingSettings = z.infer<typeof shippingSettings>;

export const saveShippingSettingsBody = registry.register('ShippingSettings', shippingSettings);

export const adminShippingSettingsResponse = registry.register(
  'AdminShippingSettings',
  z.object({
    ...shippingSettingsShape,
    availableCouriers: z
      .array(z.object({ code: z.string(), name: z.string() }))
      .describe('Couriers the shipping provider can quote'),
  }),
);

export type AdminShippingSettings = z.infer<typeof adminShippingSettingsResponse>;

// ── Store ───────────────────────────────────────────────────────────────────────────────────────

const E164 = /^\+[1-9]\d{7,14}$/;
const email = z.email().max(254);

export const storeProfile = z
  .object({
    name: z.string().trim().min(1).max(100),
    email: email.describe('Where customers reach the store; shown in emails and invoices'),
    whatsapp: z
      .string()
      .regex(E164, 'Use E.164, e.g. +6281234567890')
      .nullable()
      .describe('E.164, e.g. +6281234567890'),
    address: z.string().trim().min(1).max(300).describe('Shown under emails and on invoices'),
  })
  .strict();

export type StoreProfile = z.infer<typeof storeProfile>;

const socialLink = z
  .url({ protocol: /^https$/, hostname: z.regexes.domain })
  .max(300)
  .nullable()
  .describe('The full https address of the profile; null hides it');

export const storeSocialLinks = registry.register(
  'StoreSocialLinks',
  z
    .object({
      instagram: socialLink,
      tiktok: socialLink,
      facebook: socialLink,
      youtube: socialLink,
    })
    .strict()
    .describe('The store’s profiles on social networks, linked from the store'),
);

export type StoreSocialLinks = z.infer<typeof storeSocialLinks>;

const storeSettingsShape = {
  profile: storeProfile,
  social: storeSocialLinks,
  emailSender: z
    .object({
      name: z
        .string()
        .trim()
        .min(1)
        .max(100)
        .refine((name) => !SENDER_NAME_FORBIDDEN.test(name), 'No quotes, < > or backslashes')
        .describe('The name inboxes show the store’s emails from'),
      replyTo: email
        .nullable()
        .describe('Where replies to the store’s emails go; null for the profile email'),
    })
    .strict(),
};

/** The settings as stored; documents saved before social links existed read as having none. */
export const storeSettings = z
  .object({ ...storeSettingsShape, social: storeSocialLinks.default(NO_SOCIAL_LINKS) })
  .strict();
export type StoreSettings = z.infer<typeof storeSettings>;

export const saveStoreSettingsBody = registry.register(
  'StoreSettings',
  z
    .object({
      ...storeSettingsShape,
      social: storeSocialLinks.optional().describe('Left out, the saved links are kept'),
    })
    .strict(),
);
export type SaveStoreSettingsInput = z.infer<typeof saveStoreSettingsBody>;

/** What the store shows customers; the email sender stays private. */
export const storeResponse = registry.register(
  'Store',
  storeProfile.extend({ social: storeSocialLinks }).describe('How customers reach the store'),
);

export type StoreResponse = z.infer<typeof storeResponse>;

export const adminStoreSettingsResponse = registry.register(
  'AdminStoreSettings',
  z.object({
    ...storeSettingsShape,
    senderAddress: z
      .string()
      .nullable()
      .describe(
        'The address emails are sent from, set on the server with the email provider; null ' +
          'while emails aren’t really sent',
      ),
  }),
);

export type AdminStoreSettings = z.infer<typeof adminStoreSettingsResponse>;

// ── Paths ───────────────────────────────────────────────────────────────────────────────────────

const security = [{ [bearerAuth.name]: [] }];
const shippingPath = '/api/v1/admin/settings/shipping';

registry.registerPath({
  method: 'get',
  path: shippingPath,
  tags: ['Admin'],
  summary: 'Get shipping settings',
  description: 'The defaults until the admin first saves them.',
  security,
  responses: {
    200: dataResponse('The shipping settings', adminShippingSettingsResponse),
    ...errorResponses(401, 403),
  },
});

registry.registerPath({
  method: 'put',
  path: shippingPath,
  tags: ['Admin'],
  summary: 'Save shipping settings',
  description: 'Origin, couriers offered at checkout (SHP-2) and flat rates per zone.',
  security,
  request: { body: { content: { 'application/json': { schema: saveShippingSettingsBody } } } },
  responses: {
    200: dataResponse('The saved shipping settings', adminShippingSettingsResponse),
    ...errorResponses(400, 401, 403),
  },
});

const storePath = '/api/v1/admin/settings/store';

registry.registerPath({
  method: 'get',
  path: storePath,
  tags: ['Admin'],
  summary: 'Get store settings',
  description: 'The store profile and email sender; the defaults until the admin first saves them.',
  security,
  responses: {
    200: dataResponse('The store settings', adminStoreSettingsResponse),
    ...errorResponses(401, 403),
  },
});

registry.registerPath({
  method: 'put',
  path: storePath,
  tags: ['Admin'],
  summary: 'Save store settings',
  description:
    'The store profile and email sender (ADM-6). Emails and invoices use them from then on.',
  security,
  request: { body: { content: { 'application/json': { schema: saveStoreSettingsBody } } } },
  responses: {
    200: dataResponse('The saved store settings', adminStoreSettingsResponse),
    ...errorResponses(400, 401, 403),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/store',
  tags: ['Store'],
  summary: 'Get the store profile',
  description:
    'The store’s name, contact details and social links as the admin saved them, or the brand ' +
    'defaults until then. Saving the store settings revalidates the store’s `store` cache tag.',
  responses: {
    200: dataResponse('The store profile', storeResponse),
  },
});
