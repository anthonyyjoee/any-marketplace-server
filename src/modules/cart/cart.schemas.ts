import { z } from 'zod';

import { idParams } from '@/lib/id-params';
import { localeQuery } from '@/lib/localized';
import { bearerAuth, dataResponse, errorResponses, registry } from '@/openapi/registry';

import { CART_COOKIE, LINE_ISSUES, MAX_CART_LINES, MAX_LINE_QUANTITY } from './cart.constants';

// ── Inputs ──────────────────────────────────────────────────────────────────────────────────────

export const cartQuery = localeQuery;
export const cartLineParams = idParams;

const quantity = z.number().int().min(1).max(MAX_LINE_QUANTITY);

export const addItemBody = registry.register(
  'AddCartItem',
  z
    .object({
      variantId: z.uuid(),
      quantity: quantity.default(1).describe('Added to what the cart already has of this variant'),
    })
    .strict(),
);

export const updateItemBody = registry.register(
  'UpdateCartItem',
  z.object({ quantity: quantity.describe('The line’s new quantity') }).strict(),
);

export type AddItemBody = z.infer<typeof addItemBody>;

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
      .describe(
        'The most this line can hold now: stock (less what other lines take from the same ' +
          'stock pool), unused keys or the line limit',
      ),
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

const mutationErrors = `Changing a guest cart needs an \`Origin\` header from the store (403 otherwise).`;

registry.registerPath({
  method: 'post',
  path: '/api/v1/cart/items',
  tags: ['Cart'],
  summary: 'Add to the cart',
  description:
    `Adds a variant on sale, or more of one already in the cart, up to what is in stock (CART-2), counting other lines that draw from the same stock pool: 409 \`OUT_OF_STOCK\` with \`details: { available, inCart }\` beyond that, 409 \`CART_FULL\` past ${MAX_CART_LINES} lines. A guest without a cart gets one and the \`cart_token\` cookie. ` +
    mutationErrors,
  security: cartSecurity,
  request: {
    query: cartQuery,
    body: { content: { 'application/json': { schema: addItemBody } } },
  },
  responses: {
    200: dataResponse('The cart', cartResponse),
    ...errorResponses(400, 401, 403, 404, 409),
  },
});

registry.registerPath({
  method: 'patch',
  path: '/api/v1/cart/items/{id}',
  tags: ['Cart'],
  summary: 'Change a line’s quantity',
  description:
    'Up to what is in stock now: 409 `OUT_OF_STOCK` with `details: { available, inCart }` beyond that. ' +
    mutationErrors,
  security: cartSecurity,
  request: {
    params: cartLineParams,
    query: cartQuery,
    body: { content: { 'application/json': { schema: updateItemBody } } },
  },
  responses: {
    200: dataResponse('The cart', cartResponse),
    ...errorResponses(400, 401, 403, 404, 409),
  },
});

registry.registerPath({
  method: 'delete',
  path: '/api/v1/cart/items/{id}',
  tags: ['Cart'],
  summary: 'Remove a line',
  description: mutationErrors,
  security: cartSecurity,
  request: { params: cartLineParams, query: cartQuery },
  responses: {
    200: dataResponse('The cart', cartResponse),
    ...errorResponses(400, 401, 403, 404),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/cart/merge',
  tags: ['Cart'],
  summary: 'Merge the guest cart after sign-in',
  description:
    'Call it right after sign-in, with the access token and the `cart_token` cookie: the guest cart joins the account’s (a variant in both gets the quantities added, up to the stock), is deleted, and the cookie is cleared (CART-1). Without a guest cart it returns the account’s cart. ' +
    mutationErrors,
  security: [{ [bearerAuth.name]: [], [cartCookieAuth.name]: [] }],
  request: { query: cartQuery },
  responses: {
    200: dataResponse('The account’s cart', cartResponse),
    ...errorResponses(400, 401, 403),
  },
});
