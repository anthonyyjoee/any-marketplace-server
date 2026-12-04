import { z } from 'zod';

import { dataResponse, registry } from '@/openapi/registry';

export const healthResponse = z.object({ status: z.literal('ok') });

registry.registerPath({
  method: 'get',
  path: '/health',
  tags: ['Health'],
  summary: 'Check that the API is up',
  description: 'Used by Render to know when the service can take traffic. Needs no auth.',
  responses: { 200: dataResponse('The API is up', healthResponse) },
});
