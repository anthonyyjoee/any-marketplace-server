import { z } from 'zod';

import { errorResponses, registry } from '@/openapi/registry';

export const downloadParams = z.object({
  token: z.string().min(1).max(200).describe('From the download link of a purchase'),
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/downloads/{token}',
  tags: ['Downloads'],
  summary: 'Download a file bought',
  description:
    'The link customers get for each file of a paid purchase. Redirects to the file in storage ' +
    'through a link that works for 15 minutes, and counts one of the purchase’s 5 downloads ' +
    '(DIG-2); HEAD answers 204 without counting. 404 for a link that isn’t valid, a file no ' +
    'longer offered or an order not paid; 403 `DOWNLOAD_LIMIT_REACHED` once all are used.',
  request: { params: downloadParams },
  responses: {
    302: {
      description: 'To the file, through a storage link valid for 15 minutes',
      headers: { location: { schema: { type: 'string' } } },
    },
    ...errorResponses(403, 404),
  },
});
