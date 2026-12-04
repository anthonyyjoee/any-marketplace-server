import { z } from 'zod';

import { bearerAuth, dataResponse, errorResponses, registry } from '@/openapi/registry';

const E164 = /^\+[1-9]\d{7,14}$/;

export const profileResponse = registry.register(
  'Profile',
  z.object({
    id: z.uuid(),
    email: z.email().nullable(),
    name: z.string().nullable(),
    phone: z.string().nullable().describe('E.164, e.g. +6281234567890'),
    role: z.enum(['customer', 'admin']),
    locale: z.enum(['id', 'en']).describe('Language for emails and invoices'),
    createdAt: z.iso.datetime(),
  }),
);

export type ProfileResponse = z.infer<typeof profileResponse>;

/** Only these fields can be changed by the customer; anything else (role!) is rejected. */
export const updateProfileBody = z
  .object({
    name: z.string().trim().min(1).max(100).nullable(),
    phone: z.string().regex(E164, 'Use E.164, e.g. +6281234567890').nullable(),
    locale: z.enum(['id', 'en']),
  })
  .partial()
  .strict();

export type UpdateProfileInput = z.infer<typeof updateProfileBody>;

const security = [{ [bearerAuth.name]: [] }];

registry.registerPath({
  method: 'get',
  path: '/api/v1/me',
  tags: ['Account'],
  summary: "Get the signed-in user's profile",
  security,
  responses: {
    200: dataResponse('The profile', profileResponse),
    ...errorResponses(401),
  },
});

registry.registerPath({
  method: 'patch',
  path: '/api/v1/me',
  tags: ['Account'],
  summary: "Update the signed-in user's name, phone or language",
  security,
  request: { body: { content: { 'application/json': { schema: updateProfileBody } } } },
  responses: {
    200: dataResponse('The updated profile', profileResponse),
    ...errorResponses(400, 401),
  },
});
