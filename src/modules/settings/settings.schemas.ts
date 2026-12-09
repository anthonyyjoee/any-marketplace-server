import { z } from 'zod';

import { bearerAuth, dataResponse, errorResponses, registry } from '@/openapi/registry';

import { MAX_COURIERS, MAX_FLAT_RATE } from './settings.constants';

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
