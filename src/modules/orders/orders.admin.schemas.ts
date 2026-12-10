import { z } from 'zod';

import { localizedResponse } from '@/lib/localized';
import { paginationQuery } from '@/lib/pagination';
import {
  bearerAuth,
  dataResponse,
  errorResponses,
  pageResponse,
  registry,
} from '@/openapi/registry';

import {
  ADMIN_ORDER_SORTS,
  ADMIN_SET_STATUSES,
  ORDER_CONTENTS,
  ORDER_SEARCH_MAX_LENGTH,
  ORDER_STATUSES,
} from './orders.constants';
import { orderNumberParams } from './orders.customer.schemas';

export { orderNumberParams };

const day = z.iso.date();

export const listAdminOrdersQuery = paginationQuery.extend({
  q: z
    .string()
    .trim()
    .min(1)
    .max(ORDER_SEARCH_MAX_LENGTH)
    .optional()
    .describe('Part of the order number, or of the customer’s name or email'),
  status: z.enum(ORDER_STATUSES).optional(),
  type: z
    .enum(['physical', 'digital'])
    .optional()
    .describe('`physical`: orders with something to ship; `digital`: orders with nothing to ship'),
  from: day.optional().describe('Placed on or after this day, in Jakarta time (YYYY-MM-DD)'),
  to: day.optional().describe('Placed on or before this day, in Jakarta time (YYYY-MM-DD)'),
  customerId: z.uuid().optional().describe('Placed by this customer account'),
  sort: z.enum(ADMIN_ORDER_SORTS).default('createdAt:desc'),
});

export type ListAdminOrdersQuery = z.infer<typeof listAdminOrdersQuery>;

const amount = z.number().int().describe('Whole rupiah');
export const time = z.iso.datetime();

export const adminOrderListItem = registry.register(
  'AdminOrderListItem',
  z.object({
    number: z.string(),
    status: z.enum(ORDER_STATUSES),
    createdAt: time,
    paidAt: time.nullable(),
    customer: z.object({
      name: z.string(),
      email: z.string(),
      isGuest: z.boolean().describe('Ordered without an account'),
    }),
    total: amount,
    itemCount: z.number().int().describe('Units bought, all lines together'),
    contents: z.enum(ORDER_CONTENTS).describe('Something to ship, only digital items, or both'),
  }),
);

export type AdminOrderListItem = z.infer<typeof adminOrderListItem>;

export const shippingAddress = z.object({
  recipient: z.string(),
  phone: z.string(),
  line: z.string(),
  subdistrict: z.string().nullable(),
  district: z.string(),
  city: z.string(),
  province: z.string(),
  postalCode: z.string(),
});

const auditValues = z.record(z.string(), z.unknown()).nullable();

export const adminOrder = registry.register(
  'AdminOrder',
  z.object({
    number: z.string().describe('Also the invoice number'),
    status: z.enum(ORDER_STATUSES),
    locale: z.enum(['id', 'en']).describe('Language of the customer’s emails and invoice'),
    createdAt: time,
    paidAt: time.nullable(),
    shippedAt: time.nullable(),
    completedAt: time.nullable(),
    cancelledAt: time.nullable(),
    customer: z.object({
      userId: z.uuid().nullable().describe('Null for a guest order'),
      name: z.string(),
      email: z.string(),
      phone: z.string().describe('E.164'),
    }),
    items: z.array(
      z.object({
        id: z.uuid(),
        productId: z.uuid().nullable().describe('Null once the product is deleted'),
        type: z.enum(['physical', 'digital']),
        name: localizedResponse,
        options: z.array(z.object({ name: localizedResponse, value: localizedResponse })),
        sku: z.string(),
        price: amount.describe('Per unit, as bought'),
        quantity: z.number().int(),
        total: amount,
        weightG: z.number().int().nullable().describe('Per unit, as bought; null when digital'),
        downloads: z
          .object({
            used: z.number().int(),
            max: z.number().int(),
            lastAt: time.nullable(),
          })
          .nullable()
          .describe('Downloads of a file item, once paid; null for anything else'),
      }),
    ),
    subtotal: amount,
    shippingCost: amount,
    total: amount,
    shipping: z
      .object({
        address: shippingAddress,
        courier: z.string().nullable().describe('Courier code, e.g. `jne`, or `flat`'),
        service: z.string().nullable(),
        trackingNo: z.string().nullable(),
      })
      .nullable()
      .describe('Null for an order with nothing to ship'),
    payment: z
      .object({
        provider: z.enum(['xendit', 'fake']),
        status: z.enum(['pending', 'paid', 'expired', 'failed']),
        method: z.string().nullable(),
        amount,
        paidAt: time.nullable(),
        checkoutUrl: z.string().nullable(),
        expiresAt: time.nullable(),
      })
      .nullable()
      .describe('The latest payment attempt'),
    notes: z.string().nullable().describe('Internal notes; never shown to the customer'),
    nextStatuses: z
      .array(z.enum(ADMIN_SET_STATUSES))
      .describe('What `PATCH …/status` accepts for this order now'),
    canShip: z.boolean().describe('Whether `POST …/ship` accepts this order now'),
    canCancel: z.boolean().describe('Whether `POST …/cancel` accepts this order now'),
    refunds: z
      .array(
        z.object({
          id: z.uuid(),
          amount,
          reason: z.string(),
          method: z.enum(['provider', 'manual_bank_transfer']),
          status: z.enum(['pending', 'succeeded', 'failed']),
          createdAt: time,
          createdBy: z.object({ id: z.uuid(), name: z.string().nullable() }).nullable(),
        }),
      )
      .describe('Oldest first'),
    refundable: amount.describe('What is left to refund: paid, less refunds not failed'),
    canRefund: z.boolean().describe('Whether `POST …/refunds` accepts this order now'),
    history: z
      .array(
        z.object({
          action: z.string().describe('e.g. `status.update`'),
          before: auditValues,
          after: auditValues,
          actor: z
            .object({ id: z.uuid(), name: z.string().nullable() })
            .nullable()
            .describe('Null for the system: payments, jobs'),
          at: time,
        }),
      )
      .describe('Recorded changes, oldest first'),
  }),
);

export type AdminOrder = z.infer<typeof adminOrder>;

export const tags = ['Admin orders'];
export const security = [{ [bearerAuth.name]: [] }];

registry.registerPath({
  method: 'get',
  path: '/api/v1/admin/orders',
  tags,
  summary: 'List orders',
  description: 'Every order, filtered, searched and sorted, newest first by default (ADM-4).',
  security,
  request: { query: listAdminOrdersQuery },
  responses: {
    200: pageResponse('A page of orders', adminOrderListItem),
    ...errorResponses(400, 401, 403),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/admin/orders/{number}',
  tags,
  summary: 'Get an order',
  description:
    'Everything about one order: the customer, items in both languages, shipping, the latest ' +
    'payment, internal notes and the history of its changes (ADM-4).',
  security,
  request: { params: orderNumberParams },
  responses: {
    200: dataResponse('The order', adminOrder),
    ...errorResponses(401, 403, 404),
  },
});
