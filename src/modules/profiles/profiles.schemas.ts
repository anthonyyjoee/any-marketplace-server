import { z } from 'zod';

import { addressResponse } from '@/modules/addresses/addresses.schemas';
import { exportedOrder } from '@/modules/orders/orders.customer.schemas';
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

export const accountExport = registry.register(
  'AccountExport',
  z.object({
    exportedAt: z.iso.datetime(),
    profile: profileResponse,
    consent: z.object({
      acceptedAt: z.iso
        .datetime()
        .nullable()
        .describe(
          'When the privacy policy was accepted at sign-up; null for older or Google sign-ups',
        ),
    }),
    addresses: z.array(addressResponse),
    orders: z.array(exportedOrder).describe('Oldest first, item names in the profile language'),
  }),
);

export type AccountExport = z.infer<typeof accountExport>;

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

registry.registerPath({
  method: 'get',
  path: '/api/v1/me/export',
  tags: ['Account'],
  summary: 'Download everything the store holds about me',
  description:
    'The profile, sign-up consent, saved addresses and orders with their items and payments ' +
    '(UU PDP right of access). Sent as an attachment named `account-data-YYYY-MM-DD.json`.',
  security,
  responses: {
    200: dataResponse('The account data', accountExport),
    ...errorResponses(401),
  },
});

registry.registerPath({
  method: 'delete',
  path: '/api/v1/me',
  tags: ['Account'],
  summary: 'Delete my account',
  description:
    'Deletes the sign-in, profile, saved addresses and cart (UU PDP right to erasure). Orders are ' +
    'kept for the books without the account link. 409 `ACCOUNT_HAS_OPEN_ORDERS` while an order is ' +
    'unpaid, paid, shipping or delivered; 403 `FORBIDDEN` for admins. Sign out afterwards: the ' +
    'access token stops working when it expires.',
  security,
  responses: {
    204: { description: 'The account is deleted' },
    ...errorResponses(401, 403, 409),
  },
});
