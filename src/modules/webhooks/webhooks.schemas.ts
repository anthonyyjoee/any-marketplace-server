import { z } from 'zod';

import { dataResponse, errorResponses, registry } from '@/openapi/registry';

export const webhookReceipt = registry.register(
  'WebhookReceipt',
  z.object({
    received: z.literal(true),
    duplicate: z.boolean().describe('True when this event was handled before; nothing changed'),
  }),
);

const xenditInvoiceCallback = z
  .looseObject({
    id: z.string().describe('The invoice id'),
    external_id: z.string().describe('Our order number'),
    status: z.enum(['PENDING', 'PAID', 'SETTLED', 'EXPIRED']),
    amount: z.number(),
    payment_method: z.string().optional(),
    payment_channel: z.string().optional(),
    paid_at: z.iso.datetime({ offset: true }).optional(),
  })
  .describe('Xendit’s invoice callback; other fields are kept as sent');

/**
 * Callbacks one address may send per window: far above Xendit's own pace, so only a flood of
 * forged calls (each still checked against the token) is turned away.
 */
export const WEBHOOK_LIMIT = { max: 300, windowMs: 60 * 1000 };

registry.registerPath({
  method: 'post',
  path: '/api/v1/webhooks/xendit',
  tags: ['Webhooks'],
  summary: 'Receive a Xendit invoice callback',
  description:
    'Called by Xendit, not by the store. The `x-callback-token` header must be the account’s ' +
    'webhook verification token (401 otherwise). A paid invoice marks its order paid, and delivers its ' +
    'digital items: an order with nothing to ship is then completed. That holds even for one ' +
    'cancelled meanwhile if its stock is still there; an expired one cancels the order and ' +
    'gives its stock back. Each event is handled once: a repeat answers ' +
    '200 with `duplicate: true` and changes nothing (CHK-4). 404 while the API doesn’t take ' +
    'payments through Xendit. More than ' +
    `${WEBHOOK_LIMIT.max} calls a minute from one address: 429 \`RATE_LIMITED\`.`,
  request: {
    headers: z.object({ 'x-callback-token': z.string() }),
    body: { content: { 'application/json': { schema: xenditInvoiceCallback } } },
  },
  responses: {
    200: dataResponse('The callback was handled, now or before', webhookReceipt),
    ...errorResponses(400, 401, 404, 429),
  },
});
