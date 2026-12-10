import { z } from 'zod';

import { dataResponse, errorResponses, registry } from '@/openapi/registry';

import { adminOrder, orderNumberParams, security, tags } from './orders.admin.schemas';

/** How a refund reaches the customer. */
export const REFUND_METHODS = ['provider', 'manual_bank_transfer'] as const;

export const REFUND_REASON_MAX_LENGTH = 500;

export const refundOrderBody = registry.register(
  'RefundOrderRequest',
  z
    .object({
      amount: z.number().int().positive().describe('Whole rupiah; up to the order’s `refundable`'),
      reason: z.string().trim().min(1).max(REFUND_REASON_MAX_LENGTH),
      method: z
        .enum(REFUND_METHODS)
        .describe(
          '`provider`: back the way the customer paid, through the payment provider; ' +
            '`manual_bank_transfer`: the store already paid it back by bank transfer',
        ),
      transferRef: z
        .string()
        .trim()
        .min(1)
        .max(100)
        .optional()
        .describe('For a bank transfer: its reference, to find it in the bank statement'),
    })
    .strict()
    .refine((body) => body.method === 'manual_bank_transfer' || body.transferRef === undefined, {
      path: ['transferRef'],
      message: 'Only for a bank transfer',
    }),
);

registry.registerPath({
  method: 'post',
  path: '/api/v1/admin/orders/{number}/refunds',
  tags,
  summary: 'Refund an order',
  description:
    'Gives all or part of a paid order’s payment back, or records that the store paid it back by ' +
    'bank transfer (for virtual accounts and retail outlets, which the provider can’t refund). ' +
    'A bank transfer counts at once; through the provider, the refund may stay ' +
    'pending until its callback; once refunds give back the whole payment, the order is ' +
    'refunded, and an order not sent yet gives its stock back. 409 `REFUND_TOO_LARGE` above ' +
    '`refundable`, `REFUND_NOT_SUPPORTED` or `PARTIAL_REFUND_NOT_SUPPORTED` when the payment ' +
    'can’t be refunded that way (virtual accounts and retail outlets can’t), ' +
    '`INVALID_STATUS_TRANSITION` when `canRefund` is false; 502 when the provider failed.',
  security,
  request: {
    params: orderNumberParams,
    body: { content: { 'application/json': { schema: refundOrderBody } } },
  },
  responses: {
    200: dataResponse('The order, with the refund', adminOrder),
    ...errorResponses(400, 401, 403, 404, 409, 502),
  },
});
