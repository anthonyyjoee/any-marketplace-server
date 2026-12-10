import { z } from 'zod';

import { localeQuery } from '@/lib/localized';
import { paginationQuery } from '@/lib/pagination';
import {
  bearerAuth,
  dataResponse,
  errorResponses,
  pageResponse,
  registry,
} from '@/openapi/registry';

import { ORDER_STATUSES } from './orders.constants';

export const myOrdersQuery = paginationQuery.extend(localeQuery.shape);
export const myOrderQuery = localeQuery;
export const orderLookupQuery = localeQuery;
export const orderLookupBody = registry.register(
  'OrderLookupRequest',
  z
    .object({
      number: z.string().trim().min(1).max(60).describe('The order number, e.g. INV-20261210-0001'),
      email: z.email().max(254).describe('The email the order was placed with'),
    })
    .strict(),
);

/** Lookups one client may try per window (ACC-3). */
export const LOOKUP_LIMIT = { max: 10, windowMs: 15 * 60 * 1000 };

export const orderStatusParams = z.object({
  token: z.string().min(1).max(200).describe('`statusToken` from checkout'),
});

export const orderStatus = registry.register(
  'OrderStatus',
  z.object({
    number: z.string(),
    status: z.enum(ORDER_STATUSES),
    total: z.number().int().describe('Whole rupiah, shipping included'),
    paidAt: z.iso.datetime().nullable(),
    checkoutUrl: z.string().nullable().describe('The payment page; only while unpaid'),
    expiresAt: z.iso
      .datetime()
      .nullable()
      .describe('When an unpaid order is cancelled; only while unpaid'),
  }),
);

export type OrderStatus = z.infer<typeof orderStatus>;

export const orderNumberParams = z.object({
  number: z.string().min(1).max(60).describe('The order number, e.g. INV-20261210-0001'),
});

const amount = z.number().int().describe('Whole rupiah');

export const customerOrderListItem = registry.register(
  'CustomerOrderListItem',
  z.object({
    number: z.string(),
    status: z.enum(ORDER_STATUSES),
    total: amount,
    itemCount: z.number().int().describe('Units bought, all lines together'),
    firstItemName: z.string().describe('The first line’s name, to recognize the order by'),
    createdAt: z.iso.datetime(),
  }),
);

const shippingAddress = z.object({
  recipient: z.string(),
  phone: z.string(),
  line: z.string(),
  subdistrict: z.string().nullable(),
  district: z.string(),
  city: z.string(),
  province: z.string(),
  postalCode: z.string(),
});

export const customerOrder = registry.register(
  'CustomerOrder',
  z.object({
    number: z.string().describe('Also the invoice number'),
    status: z.enum(ORDER_STATUSES),
    createdAt: z.iso.datetime(),
    paidAt: z.iso.datetime().nullable(),
    shippedAt: z.iso.datetime().nullable(),
    completedAt: z.iso.datetime().nullable(),
    cancelledAt: z.iso.datetime().nullable(),
    items: z.array(
      z.object({
        type: z.enum(['physical', 'digital']),
        name: z.string(),
        options: z.array(z.object({ name: z.string(), value: z.string() })),
        sku: z.string(),
        price: amount.describe('Per unit, as bought'),
        quantity: z.number().int(),
        total: amount,
      }),
    ),
    subtotal: amount,
    shippingCost: amount,
    total: amount,
    shipping: z
      .object({
        address: shippingAddress,
        courier: z.string().nullable().describe('RajaOngkir courier code, e.g. `jne`'),
        service: z.string().nullable(),
        trackingNo: z.string().nullable().describe('Set once the order has shipped'),
      })
      .nullable()
      .describe('Null for an order with nothing to ship'),
    payment: z
      .object({
        method: z.string().nullable(),
        checkoutUrl: z.string().nullable().describe('The payment page; only while unpaid'),
        expiresAt: z.iso.datetime().nullable(),
      })
      .nullable(),
    invoiceAvailable: z.boolean().describe('Once paid: `GET …/invoice` sends the PDF'),
  }),
);

/** An order in the customer's data export: what the account shows, plus contact and payments. */
export const exportedOrder = registry.register(
  'ExportedOrder',
  customerOrder.extend({
    contact: z.object({ name: z.string(), email: z.string(), phone: z.string() }),
    payments: z
      .array(
        z.object({
          status: z.enum(['pending', 'paid', 'expired', 'failed']),
          method: z.string().nullable(),
          amount,
          createdAt: z.iso.datetime(),
          paidAt: z.iso.datetime().nullable(),
        }),
      )
      .describe('Every payment attempt, newest first'),
  }),
);

export type CustomerOrder = z.infer<typeof customerOrder>;
export type ExportedOrder = z.infer<typeof exportedOrder>;
export type CustomerOrderListItem = z.infer<typeof customerOrderListItem>;

const tags = ['Orders'];
const security = [{ [bearerAuth.name]: [] }];

registry.registerPath({
  method: 'get',
  path: '/api/v1/me/orders',
  tags,
  summary: 'List my orders',
  description: 'The signed-in customer’s orders, newest first (ACC-2).',
  security,
  request: { query: myOrdersQuery },
  responses: {
    200: pageResponse('A page of orders', customerOrderListItem),
    ...errorResponses(400, 401),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/me/orders/{number}',
  tags,
  summary: 'Get one of my orders',
  description:
    'Items as bought, totals, shipping with the tracking number once shipped, and the payment ' +
    '(ACC-2). 404 for an order that isn’t the signed-in customer’s.',
  security,
  request: { params: orderNumberParams, query: myOrderQuery },
  responses: {
    200: dataResponse('The order', customerOrder),
    ...errorResponses(400, 401, 404),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/orders/lookup',
  tags,
  summary: 'Look up an order',
  description:
    'For guests: the order with this number, if it was placed with this email (ACC-3); the same ' +
    `404 otherwise. ${LOOKUP_LIMIT.max} tries per ${LOOKUP_LIMIT.windowMs / 60_000} minutes, ` +
    'then 429 `RATE_LIMITED`.',
  request: {
    query: orderLookupQuery,
    body: { content: { 'application/json': { schema: orderLookupBody } } },
  },
  responses: {
    200: dataResponse('The order', customerOrder),
    ...errorResponses(400, 404, 429),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/orders/status/{token}',
  tags,
  summary: 'Follow an order’s status',
  description:
    'For the payment return page, which has the token from checkout or the return URL: whether ' +
    'the order is paid yet, still waiting (with its payment page) or cancelled because it expired ' +
    '(CHK-4, CHK-5). 404 for a token that isn’t valid.',
  request: { params: orderStatusParams },
  responses: {
    200: dataResponse('The status', orderStatus),
    ...errorResponses(404),
  },
});
