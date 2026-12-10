import { z } from 'zod';

import { indonesianPhone, requiredText, shippingDestination } from '@/lib/address-fields';
import { idParams } from '@/lib/id-params';
import { bearerAuth, dataResponse, errorResponses, registry } from '@/openapi/registry';

/** How many addresses one customer can save. */
export const MAX_ADDRESSES = 20;

const fields = {
  recipient: requiredText(100),
  phone: indonesianPhone,
  line: requiredText(300).describe('Street, number, RT/RW and other details'),
  destination: shippingDestination,
};

export const createAddressBody = registry.register(
  'CreateAddressRequest',
  z
    .object({
      ...fields,
      isDefault: z
        .boolean()
        .default(false)
        .describe('Make it the default; the first address saved always is'),
    })
    .strict(),
);

export const updateAddressBody = registry.register(
  'UpdateAddressRequest',
  z
    .object({
      ...fields,
      isDefault: z
        .literal(true)
        .describe('Make it the default; to change the default, set another one'),
    })
    .partial()
    .strict()
    .refine((body) => Object.keys(body).length > 0, 'Send at least one field'),
);

export const addressParams = idParams;

export const addressResponse = registry.register(
  'Address',
  z.object({
    id: z.uuid(),
    recipient: z.string(),
    phone: z.string(),
    line: z.string(),
    destination: z
      .object({
        id: z.number().int(),
        province: z.string(),
        city: z.string(),
        district: z.string(),
        subdistrict: z.string().nullable(),
        postalCode: z.string(),
      })
      .describe('Ready to send as `shipping.destination` at checkout'),
    isDefault: z.boolean(),
    createdAt: z.iso.datetime(),
  }),
);

export type CreateAddressBody = z.infer<typeof createAddressBody>;
export type UpdateAddressBody = z.infer<typeof updateAddressBody>;
export type AddressResponse = z.infer<typeof addressResponse>;

const tags = ['Addresses'];
const security = [{ [bearerAuth.name]: [] }];

registry.registerPath({
  method: 'get',
  path: '/api/v1/me/addresses',
  tags,
  summary: 'List my saved addresses',
  description: 'The default first, then the newest.',
  security,
  responses: {
    200: dataResponse('The addresses', z.array(addressResponse)),
    ...errorResponses(401),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/me/addresses',
  tags,
  summary: 'Save an address',
  description: `409 \`ADDRESS_BOOK_FULL\` past ${MAX_ADDRESSES} addresses.`,
  security,
  request: { body: { content: { 'application/json': { schema: createAddressBody } } } },
  responses: {
    201: dataResponse('The saved address', addressResponse),
    ...errorResponses(400, 401, 409),
  },
});

registry.registerPath({
  method: 'patch',
  path: '/api/v1/me/addresses/{id}',
  tags,
  summary: 'Change a saved address',
  description: 'Only the fields sent change. 404 for an address that isn’t mine.',
  security,
  request: {
    params: addressParams,
    body: { content: { 'application/json': { schema: updateAddressBody } } },
  },
  responses: {
    200: dataResponse('The address', addressResponse),
    ...errorResponses(400, 401, 404),
  },
});

registry.registerPath({
  method: 'delete',
  path: '/api/v1/me/addresses/{id}',
  tags,
  summary: 'Delete a saved address',
  description: 'Deleting the default makes the newest remaining address the default.',
  security,
  request: { params: addressParams },
  responses: {
    204: { description: 'Deleted' },
    ...errorResponses(401, 404),
  },
});
