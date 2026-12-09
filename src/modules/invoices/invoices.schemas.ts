import { z } from 'zod';

import { bearerAuth, errorResponses, registry } from '@/openapi/registry';

export const invoiceParams = z.object({
  number: z.string().min(1).max(60).describe('The order number, e.g. INV-20261210-0001'),
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/me/orders/{number}/invoice',
  tags: ['Orders'],
  summary: 'Download the invoice of one of my orders',
  description:
    'The PDF invoice of a paid order of the signed-in customer, in the order’s language (ACC-2). ' +
    'The invoice number is the order number; there is no tax line. 404 for an order that isn’t ' +
    'theirs or isn’t paid.',
  security: [{ [bearerAuth.name]: [] }],
  request: { params: invoiceParams },
  responses: {
    200: {
      description: 'The invoice',
      content: { 'application/pdf': { schema: { type: 'string', format: 'binary' } } },
    },
    ...errorResponses(401, 404),
  },
});
