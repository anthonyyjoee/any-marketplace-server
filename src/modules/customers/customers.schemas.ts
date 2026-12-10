import { z } from 'zod';

import { idParams } from '@/lib/id-params';
import { LOCALES } from '@/lib/localized';
import { paginationQuery } from '@/lib/pagination';
import { addressResponse } from '@/modules/addresses/addresses.schemas';
import { adminOrderListItem } from '@/modules/orders/orders.admin.schemas';
import {
  bearerAuth,
  dataResponse,
  errorResponses,
  pageResponse,
  registry,
} from '@/openapi/registry';

import {
  CUSTOMER_SEARCH_MAX_LENGTH,
  CUSTOMER_SORTS,
  RECENT_ORDERS_LIMIT,
} from './customers.constants';

export const listCustomersQuery = paginationQuery.extend({
  q: z
    .string()
    .trim()
    .min(1)
    .max(CUSTOMER_SEARCH_MAX_LENGTH)
    .optional()
    .describe('Part of the customer’s name, email or phone number'),
  sort: z.enum(CUSTOMER_SORTS).default('createdAt:desc'),
});

export type ListCustomersQuery = z.infer<typeof listCustomersQuery>;

export const customerParams = idParams;

const amount = z.number().int().describe('Whole rupiah');

const customerFields = {
  id: z.uuid(),
  name: z.string().nullable(),
  email: z.string().nullable().describe('The sign-in email'),
  phone: z.string().nullable().describe('E.164'),
  locale: z.enum(LOCALES).describe('Language of their emails'),
  createdAt: z.iso.datetime().describe('When they signed up'),
  orderCount: z.number().int().describe('Orders placed, in any status'),
  totalSpent: amount.describe('Totals of their paid orders, less refunds'),
  lastOrderAt: z.iso.datetime().nullable(),
};

export const adminCustomerListItem = registry.register(
  'AdminCustomerListItem',
  z.object(customerFields),
);

export type AdminCustomerListItem = z.infer<typeof adminCustomerListItem>;

export const adminCustomer = registry.register(
  'AdminCustomer',
  z.object({
    ...customerFields,
    addresses: z.array(addressResponse),
    recentOrders: z
      .array(adminOrderListItem)
      .describe(
        `Their latest ${RECENT_ORDERS_LIMIT} orders; ` +
          '`GET /api/v1/admin/orders?customerId=` lists them all',
      ),
  }),
);

export type AdminCustomer = z.infer<typeof adminCustomer>;

// ── Paths ───────────────────────────────────────────────────────────────────────────────────────

const tags = ['Admin'];
const security = [{ [bearerAuth.name]: [] }];

registry.registerPath({
  method: 'get',
  path: '/api/v1/admin/customers',
  tags,
  summary: 'List customers',
  description: 'Customer accounts (ADM-5). Guests, who order without an account, aren’t listed.',
  security,
  request: { query: listCustomersQuery },
  responses: {
    200: pageResponse('A page of customers', adminCustomerListItem),
    ...errorResponses(400, 401, 403),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/admin/customers/{id}',
  tags,
  summary: 'Get a customer',
  description: 'Their details, saved addresses and latest orders. Read-only.',
  security,
  request: { params: customerParams },
  responses: {
    200: dataResponse('The customer', adminCustomer),
    ...errorResponses(400, 401, 403, 404),
  },
});
