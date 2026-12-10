import { z } from 'zod';

import { localeQuery } from '@/lib/localized';
import { paginationQuery } from '@/lib/pagination';
import { bearerAuth, errorResponses, pageResponse, registry } from '@/openapi/registry';

export const libraryQuery = paginationQuery.extend(localeQuery.shape);

export const libraryItem = registry.register(
  'LibraryItem',
  z.object({
    orderNumber: z.string(),
    paidAt: z.iso.datetime(),
    name: z.string(),
    options: z.array(z.object({ name: z.string(), value: z.string() })),
    quantity: z.number().int(),
    files: z
      .array(z.object({ filename: z.string(), url: z.url() }))
      .describe('Download links; each download counts against `downloads`'),
    downloads: z
      .object({ used: z.number().int(), max: z.number().int() })
      .nullable()
      .describe('Downloads used of those the purchase allows (DIG-2); null without files'),
    keys: z.array(z.string()).describe('License keys, one per unit bought (DIG-3)'),
    missingKeys: z
      .number()
      .int()
      .describe('Keys still owed because the store ran out; the seller follows up'),
  }),
);

export type LibraryItem = z.infer<typeof libraryItem>;

registry.registerPath({
  method: 'get',
  path: '/api/v1/me/library',
  tags: ['Library'],
  summary: 'List my digital purchases',
  description:
    'Every digital item of the signed-in customer’s paid orders, with its download links and ' +
    'license keys, the latest bought first. Refunded and cancelled orders drop out.',
  security: [{ [bearerAuth.name]: [] }],
  request: { query: libraryQuery },
  responses: {
    200: pageResponse('A page of digital purchases', libraryItem),
    ...errorResponses(400, 401),
  },
});
