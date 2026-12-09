import { z } from 'zod';

import { localeQuery } from '@/lib/localized';
import { ORDER_STATUSES } from '@/modules/orders/orders.constants';
import { bearerAuth, dataResponse, errorResponses, registry } from '@/openapi/registry';

const text = (maxLength: number) => z.string().trim().min(1).max(maxLength);

/** Indonesian numbers in E.164 (CHK-1): +62, then 8 to 13 digits without the leading 0. */
const phone = z
  .string()
  .trim()
  .regex(/^\+62[1-9]\d{7,12}$/, 'Use +62 and the number without its leading 0')
  .describe('E.164, e.g. +6281234567890');

export const checkoutContact = z
  .object({ email: z.email().max(254), name: text(100), phone })
  .strict()
  .describe('Who the order is for; guests give it at checkout (CHK-1)');

export const checkoutShipping = z
  .object({
    recipient: text(100),
    phone,
    line: text(300).describe('Street, number, RT/RW and other details'),
    destination: z
      .object({
        id: z.number().int().positive(),
        province: text(100),
        city: text(100),
        district: text(100),
        subdistrict: text(100).nullable(),
        postalCode: z.string().regex(/^\d{5}$/),
      })
      .strict()
      .describe('The destination picked from `GET /api/v1/shipping/destinations`'),
    courier: text(20).describe('`courier` of the rate picked from `POST /api/v1/shipping/rates`'),
    service: text(50).describe('`service` of that rate'),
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
        .describe('The store page the payment page sends the customer back to; `order` is added'),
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
    '`CHECKOUT_IN_PROGRESS`. 502 `PAYMENT_PROVIDER_ERROR`: nothing was ordered, the cart is kept.',
  security: [{ [bearerAuth.name]: [] }, {}],
  request: {
    query: checkoutQuery,
    headers: z.object({ 'idempotency-key': idempotencyKey }),
    body: { content: { 'application/json': { schema: checkoutBody } } },
  },
  responses: {
    200: dataResponse('The order a previous submit with this key placed', checkoutResult),
    201: dataResponse('The order, waiting for payment', checkoutResult),
    ...errorResponses(400, 403, 409, 502),
  },
});
