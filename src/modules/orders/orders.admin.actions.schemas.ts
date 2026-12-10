import { z } from 'zod';

import { localizedResponse } from '@/lib/localized';
import { dataResponse, errorResponses, registry } from '@/openapi/registry';

import {
  adminOrder,
  orderNumberParams,
  security,
  shippingAddress,
  tags,
  time,
} from './orders.admin.schemas';
import {
  ADMIN_SET_STATUSES,
  BULK_ORDERS_MAX,
  ORDER_NOTES_MAX_LENGTH,
  TRACKING_NO_MAX_LENGTH,
  TRACKING_NO_PATTERN,
} from './orders.constants';

// What the admin does to an order (ADM-4, SHP-3): each answers with the order as it is now.

export const changeOrderStatusBody = registry.register(
  'ChangeOrderStatusRequest',
  z.object({ status: z.enum(ADMIN_SET_STATUSES) }).strict(),
);

export const changeOrdersStatusBody = registry.register(
  'ChangeOrdersStatusRequest',
  z
    .object({
      numbers: z
        .array(orderNumberParams.shape.number)
        .min(1)
        .max(BULK_ORDERS_MAX)
        .refine((numbers) => new Set(numbers).size === numbers.length, 'Each order once')
        .describe(`Up to ${BULK_ORDERS_MAX} order numbers`),
      status: z.enum(ADMIN_SET_STATUSES),
    })
    .strict(),
);

export const changeOrdersStatusResponse = registry.register(
  'ChangeOrdersStatusResult',
  z.object({
    results: z.array(
      z.object({
        number: z.string(),
        result: z.enum(['changed', 'not_found', 'invalid_transition']),
      }),
    ),
  }),
);

export const shipOrderBody = registry.register(
  'ShipOrderRequest',
  z
    .object({
      trackingNo: z
        .string()
        .trim()
        .min(1)
        .max(TRACKING_NO_MAX_LENGTH)
        .regex(TRACKING_NO_PATTERN)
        .describe('The courier’s tracking number (resi)'),
      courier: z
        .string()
        .trim()
        .toLowerCase()
        .min(1)
        .max(20)
        .optional()
        .describe('The courier that took the parcel, when not the one chosen at checkout'),
      service: z.string().trim().min(1).max(50).optional().describe('Its service, e.g. `REG`'),
    })
    .strict(),
);

export type ShipOrderInput = z.infer<typeof shipOrderBody>;

export const orderItemParams = orderNumberParams.extend({ itemId: z.uuid() });

export const orderNotesBody = registry.register(
  'OrderNotesRequest',
  z
    .object({
      notes: z
        .string()
        .trim()
        .max(ORDER_NOTES_MAX_LENGTH)
        .describe('Replaces the notes; empty removes them'),
    })
    .strict(),
);

export const packingSlip = registry.register(
  'PackingSlip',
  z.object({
    number: z.string(),
    createdAt: time,
    shipTo: shippingAddress,
    courier: z.string().nullable(),
    service: z.string().nullable(),
    trackingNo: z.string().nullable(),
    items: z
      .array(
        z.object({
          name: localizedResponse,
          options: z.array(z.object({ name: localizedResponse, value: localizedResponse })),
          sku: z.string(),
          quantity: z.number().int(),
          weightG: z.number().int().nullable().describe('Per unit'),
        }),
      )
      .describe('Only what goes in the parcel: digital items are left out'),
    totalWeightG: z.number().int().describe('All units together'),
    notes: z.string().nullable().describe('Internal notes, for whoever packs it'),
  }),
);

export type PackingSlip = z.infer<typeof packingSlip>;

registry.registerPath({
  method: 'patch',
  path: '/api/v1/admin/orders/{number}/status',
  tags,
  summary: 'Change an order’s status',
  description:
    'Moves the order to processing, delivered or completed, as its `nextStatuses` allow, and ' +
    'records who did it. Shipping, cancelling and refunding have their own actions. 409 ' +
    '`INVALID_STATUS_TRANSITION` when the order’s status doesn’t allow the change.',
  security,
  request: {
    params: orderNumberParams,
    body: { content: { 'application/json': { schema: changeOrderStatusBody } } },
  },
  responses: {
    200: dataResponse('The order, changed', adminOrder),
    ...errorResponses(400, 401, 403, 404, 409),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/admin/orders/{number}/ship',
  tags,
  summary: 'Ship an order',
  description:
    'Records the tracking number, marks a paid or processing order shipped and emails the ' +
    'customer (SHP-3). `courier` and `service` replace the ones chosen at checkout, for example ' +
    'for an order at the flat rate. 409 `INVALID_STATUS_TRANSITION` when `canShip` is false.',
  security,
  request: {
    params: orderNumberParams,
    body: { content: { 'application/json': { schema: shipOrderBody } } },
  },
  responses: {
    200: dataResponse('The order, shipped', adminOrder),
    ...errorResponses(400, 401, 403, 404, 409),
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/admin/orders/{number}/notes',
  tags,
  summary: 'Save an order’s internal notes',
  description: 'Notes for the store only; the customer never sees them.',
  security,
  request: {
    params: orderNumberParams,
    body: { content: { 'application/json': { schema: orderNotesBody } } },
  },
  responses: {
    200: dataResponse('The order', adminOrder),
    ...errorResponses(400, 401, 403, 404),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/admin/orders/{number}/cancel',
  tags,
  summary: 'Cancel an unpaid order',
  description:
    'Cancels an order still waiting for payment and gives its stock back, recording who did it. ' +
    'A paid order is refunded instead. If the customer still pays the old payment page, the ' +
    'order re-opens when its stock is there. 409 `INVALID_STATUS_TRANSITION` when `canCancel` ' +
    'is false.',
  security,
  request: { params: orderNumberParams },
  responses: {
    200: dataResponse('The order, cancelled', adminOrder),
    ...errorResponses(401, 403, 404, 409),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/admin/orders/{number}/packing-slip',
  tags,
  summary: 'Get an order’s packing slip',
  description:
    'What goes in the parcel and where it goes, for printing. 409 `INVALID_STATUS_TRANSITION` ' +
    'for an order with nothing to ship or not paid for.',
  security,
  request: { params: orderNumberParams },
  responses: {
    200: dataResponse('The packing slip', packingSlip),
    ...errorResponses(401, 403, 404, 409),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/admin/orders/{number}/items/{itemId}/downloads/reset',
  tags,
  summary: 'Give a file item its downloads back',
  description:
    'Sets the item’s used downloads back to zero (DIG-2), for a customer who lost the file or ' +
    'ran out, and records who did it. 404 when the item isn’t the order’s or has no downloads.',
  security,
  request: { params: orderItemParams },
  responses: {
    200: dataResponse('The order, with the item’s downloads reset', adminOrder),
    ...errorResponses(401, 403, 404),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/admin/orders/status',
  tags,
  summary: 'Change several orders’ status',
  description:
    'Moves each order to processing, delivered or completed as its own change, with its own ' +
    'audit record. An order that is missing or whose status doesn’t allow it is reported as ' +
    '`not_found` or `invalid_transition` and the rest still go. Results follow the order of ' +
    '`numbers`.',
  security,
  request: { body: { content: { 'application/json': { schema: changeOrdersStatusBody } } } },
  responses: {
    200: dataResponse('What happened to each order', changeOrdersStatusResponse),
    ...errorResponses(400, 401, 403),
  },
});
