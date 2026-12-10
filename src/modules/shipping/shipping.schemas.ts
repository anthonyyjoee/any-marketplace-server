import { z } from 'zod';

import { dataResponse, errorResponses, registry } from '@/openapi/registry';

import { MAX_SEARCH_LENGTH, MAX_WEIGHT_G, MIN_SEARCH_LENGTH } from './shipping.constants';

// ── Inputs ──────────────────────────────────────────────────────────────────────────────────────

export const destinationsQuery = z.object({
  q: z
    .string()
    .trim()
    .min(MIN_SEARCH_LENGTH)
    .max(MAX_SEARCH_LENGTH)
    .describe('Part of a kelurahan, kecamatan or city name, or a postal code'),
});

const place = z.string().trim().min(1).max(100);

export const ratesBody = registry.register(
  'ShippingRatesRequest',
  z
    .object({
      destination: z
        .object({ id: z.number().int().positive(), province: place, city: place })
        .strict()
        .describe('The destination the customer picked from the search'),
      weightG: z
        .number()
        .int()
        .min(0)
        .max(MAX_WEIGHT_G)
        .describe('Total weight in grams: the cart’s `weightG` (0 is quoted as 1 g)'),
    })
    .strict(),
);

export type RatesInput = z.infer<typeof ratesBody>;

// ── Responses ───────────────────────────────────────────────────────────────────────────────────

export const shippingDestination = registry.register(
  'ShippingDestination',
  z.object({
    id: z.number().int().describe('RajaOngkir destination id; send it back for rates and orders'),
    label: z.string().describe('The whole place in one line, for the search results'),
    province: z.string(),
    city: z.string(),
    district: z.string().describe('Kecamatan'),
    subdistrict: z.string().nullable().describe('Kelurahan or desa, when there is one'),
    postalCode: z.string(),
  }),
);

export const shippingRate = registry.register(
  'ShippingRate',
  z.object({
    courier: z.string().describe('Courier code, or `flat` for the store’s flat rate'),
    courierName: z.string(),
    service: z.string().describe('The courier’s service code, e.g. `REG`'),
    description: z.string(),
    cost: z.number().int().describe('Whole rupiah'),
    etd: z.string().nullable().describe('Estimated delivery time as the courier words it'),
  }),
);

export const shippingRatesResponse = registry.register(
  'ShippingRates',
  z.object({
    source: z
      .enum(['live', 'flat'])
      .describe('`flat` when live rates were unavailable and the flat rate for the zone applies'),
    rates: z.array(shippingRate).describe('Cheapest first'),
  }),
);

export type ShippingRatesResponse = z.infer<typeof shippingRatesResponse>;

/** Searches one client may make per window; the address form searches as the customer types. */
export const DESTINATIONS_LIMIT = { max: 60, windowMs: 60 * 1000 };
/** Rate quotes one client may ask for per window. */
export const RATES_LIMIT = { max: 30, windowMs: 60 * 1000 };

// ── Paths ───────────────────────────────────────────────────────────────────────────────────────

registry.registerPath({
  method: 'get',
  path: '/api/v1/shipping/destinations',
  tags: ['Shipping'],
  summary: 'Search shipping destinations',
  description:
    'Kelurahan matching the search, for the address form. Debounce it: each new search uses ' +
    'the shipping provider’s daily quota. ' +
    `${DESTINATIONS_LIMIT.max} searches per minute, then 429 \`RATE_LIMITED\`.`,
  request: { query: destinationsQuery },
  responses: {
    200: dataResponse('Matching destinations, at most 10', z.array(shippingDestination)),
    ...errorResponses(400, 429, 502),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/shipping/rates',
  tags: ['Shipping'],
  summary: 'Get shipping rates',
  description:
    'Services of the couriers the store offers, from its origin to the destination (SHP-1). ' +
    'When they are unavailable, the store’s flat rate for the zone instead. ' +
    `${RATES_LIMIT.max} quotes per minute, then 429 \`RATE_LIMITED\`.`,
  request: { body: { content: { 'application/json': { schema: ratesBody } } } },
  responses: {
    200: dataResponse('The rates', shippingRatesResponse),
    ...errorResponses(400, 429),
  },
});
