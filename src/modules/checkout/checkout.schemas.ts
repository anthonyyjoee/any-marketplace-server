import { z } from 'zod';

import { indonesianPhone, requiredText, shippingDestination } from '@/lib/address-fields';
import { localeQuery } from '@/lib/localized';
import { ORDER_STATUSES } from '@/modules/orders/orders.constants';
import { bearerAuth, dataResponse, errorResponses, registry } from '@/openapi/registry';

export const checkoutContact = z
  .object({ email: z.email().max(254), name: requiredText(100), phone: indonesianPhone })
  .strict()
  .describe('Who the order is for; guests give it at checkout (CHK-1)');

export const checkoutShipping = z
  .object({
    recipient: requiredText(100),
    phone: indonesianPhone,
    line: requiredText(300).describe('Street, number, RT/RW and other details'),
    destination: shippingDestination,
    courier: requiredText(20).describe(
      '`courier` of the rate picked from `POST /api/v1/shipping/rates`',
    ),
    service: requiredText(50).describe('`service` of that rate'),
  })
  .strict();

export type CheckoutContact = z.infer<typeof checkoutContact>;
export type CheckoutShipping = z.infer<typeof checkoutShipping>;

export const checkoutBody = registry.register(
  'CheckoutRequest',
  z
    .object({
      contact: checkoutContact,
      shipping: checkoutShipping
        .nullable()
        .describe('Required when the cart has a physical item; null for a digital-only cart'),
      returnUrl: z
        .url({ protocol: /^https?$/ })
        .max(500)
        .describe(
          'The store page the payment page sends the customer back to; `order` and `token` are added',
        ),
    })
    .strict(),
);

export const checkoutQuery = localeQuery;

export const idempotencyKey = z
  .string()
  .regex(/^[\w-]{8,100}$/, 'Use 8 to 100 letters, digits, - or _, e.g. a UUID')
  .describe('One per checkout attempt; repeating it returns the same order');

// ── Responses ───────────────────────────────────────────────────────────────────────────────────

export const checkoutResult = registry.register(
  'CheckoutResult',
  z.object({
    orderNumber: z.string().describe('Also the invoice number, e.g. INV-20261210-0001'),
    statusToken: z
      .string()
      .describe('For `GET /api/v1/orders/status/{token}`; also added to the return URL as `token`'),
    status: z.enum(ORDER_STATUSES),
    total: z.number().int().describe('Whole rupiah, shipping included'),
    checkoutUrl: z
      .string()
      .nullable()
      .describe('The payment page to send the customer to; null only while a repeat is placed'),
    expiresAt: z.iso.datetime().nullable().describe('When the payment and the held stock expire'),
  }),
);

export type CheckoutResult = z.infer<typeof checkoutResult>;

/** Orders one client may try to place per window; each starts a payment with Xendit. */
export const CHECKOUT_LIMIT = { max: 10, windowMs: 10 * 60 * 1000 };

// ── Paths ───────────────────────────────────────────────────────────────────────────────────────

registry.registerPath({
  method: 'post',
  path: '/api/v1/checkout',
  tags: ['Checkout'],
  summary: 'Place an order and start its payment',
  description:
    'Turns the signed-in customer’s cart (or the guest cart of the `cart_token` cookie) into an ' +
    'order waiting for payment, holds its stock for 30 minutes and starts a Xendit invoice that ' +
    'expires with it (CHK-1–3). Send the customer to `checkoutUrl`; the order is marked paid ' +
    'only by Xendit’s callback. 201 for a new order; 200 with the same order for a repeated ' +
    '`Idempotency-Key`. 409: `CART_EMPTY`, `CART_NOT_READY` (`details.lines`), `CART_CHANGED`, ' +
    '`OUT_OF_STOCK`, `SHIPPING_RATE_CHANGED` (pick a service again), `IDEMPOTENCY_KEY_REUSED`, ' +
    '`CHECKOUT_IN_PROGRESS`. 502 `PAYMENT_PROVIDER_ERROR`: nothing was ordered, the cart is kept. ' +
    `${CHECKOUT_LIMIT.max} tries per ${CHECKOUT_LIMIT.windowMs / 60_000} minutes, then 429 ` +
    '`RATE_LIMITED`.',
  security: [{ [bearerAuth.name]: [] }, {}],
  request: {
    query: checkoutQuery,
    headers: z.object({ 'idempotency-key': idempotencyKey }),
    body: { content: { 'application/json': { schema: checkoutBody } } },
  },
  responses: {
    200: dataResponse('The order a previous submit with this key placed', checkoutResult),
    201: dataResponse('The order, waiting for payment', checkoutResult),
    ...errorResponses(400, 403, 409, 429, 502),
  },
});
