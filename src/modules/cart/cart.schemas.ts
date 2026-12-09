import { z } from 'zod';

import { localeQuery } from '@/lib/localized';
import { bearerAuth, dataResponse, errorResponses, registry } from '@/openapi/registry';

import { CART_COOKIE, LINE_ISSUES, MAX_LINE_QUANTITY } from './cart.constants';

// ── Inputs ──────────────────────────────────────────────────────────────────────────────────────

export const cartQuery = localeQuery;

// ── Responses ───────────────────────────────────────────────────────────────────────────────────

const amount = z.number().int().describe('Whole rupiah');

export const cartLine = registry.register(
  'CartLine',
  z.object({
    id: z.uuid(),
    variantId: z.uuid(),
    productId: z.uuid(),
    type: z.enum(['physical', 'digital']),
    slug: z.string().describe('The product page’s slug in the requested language'),
    name: z.string(),
    options: z
      .array(z.object({ name: z.string(), value: z.string() }))
      .describe('The chosen value of each option, e.g. Size: 250 g; empty without options'),
    sku: z.string(),
    image: z.object({ url: z.string(), alt: z.string() }).nullable(),
    price: amount.describe('Whole rupiah per unit, as it is now'),
    compareAtPrice: amount.nullable(),
    weightG: z.number().int().nullable().describe('Grams per unit; null for digital items'),
    quantity: z.number().int().min(1),
    maxQuantity: z
      .number()
      .int()
      .min(0)
      .max(MAX_LINE_QUANTITY)
      .describe('The most this line can hold now: stock, unused keys or the line limit'),
    lineTotal: amount.describe('price × quantity'),
    issue: z
      .enum(LINE_ISSUES)
      .nullable()
      .describe(
        'Why the line can’t be bought as it is: no longer on sale, sold out, or more than is in stock',
      ),
  }),
);

export const cartResponse = registry.register(
  'Cart',
  z.object({
    items: z.array(cartLine),
    itemCount: z.number().int().describe('Units over every line, for the cart badge'),
    subtotal: amount.describe('Lines without an issue only'),
    weightG: z.number().int().describe('Grams of the physical lines without an issue'),
    hasPhysical: z.boolean().describe('Whether checkout needs an address and a courier'),
    canCheckout: z.boolean().describe('Some lines, none with an issue'),
  }),
);

export type CartLine = z.infer<typeof cartLine>;
export type CartResponse = z.infer<typeof cartResponse>;

// ── Paths ───────────────────────────────────────────────────────────────────────────────────────

export const cartCookieAuth = registry.registerComponent('securitySchemes', 'cartCookie', {
  type: 'apiKey',
  in: 'cookie',
  name: CART_COOKIE,
  description: 'The guest cart, set by the API on the first item added',
});

/** A signed-in customer's cart by their token, or a guest's by the cookie. */
export const cartSecurity = [{ [bearerAuth.name]: [] }, { [cartCookieAuth.name]: [] }];

registry.registerPath({
  method: 'get',
  path: '/api/v1/cart',
  tags: ['Cart'],
  summary: 'Get the cart',
  description:
    'The signed-in customer’s cart, or the guest cart of the `cart_token` cookie, with prices and stock as they are now (CART-1). Empty when there is none yet.',
  security: cartSecurity,
  request: { query: cartQuery },
  responses: {
    200: dataResponse('The cart', cartResponse),
    ...errorResponses(400, 401),
  },
});
