import { AppError } from '@/lib/errors/app-error';
import { toApiAmount } from '@/lib/money';
import { toPageMeta, toSkipTake } from '@/lib/pagination';
import type { PageMeta } from '@/lib/pagination';
import { listAddresses } from '@/modules/addresses/addresses.service';
import { listAdminOrders } from '@/modules/orders/orders.admin.service';

import { RECENT_ORDERS_LIMIT } from './customers.constants';
import { findCustomerById, findCustomers } from './customers.repository';
import type { CustomerRow } from './customers.repository';
import type { AdminCustomer, AdminCustomerListItem, ListCustomersQuery } from './customers.schemas';

function toCustomerListItem(row: CustomerRow): AdminCustomerListItem {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    locale: row.locale,
    createdAt: row.createdAt.toISOString(),
    orderCount: row.orderCount,
    totalSpent: toApiAmount(row.paid - row.refunded),
    lastOrderAt: row.lastOrderAt?.toISOString() ?? null,
  };
}

/** Customer accounts for the admin (ADM-5). */
export async function listCustomers(
  query: ListCustomersQuery,
): Promise<{ rows: AdminCustomerListItem[]; meta: PageMeta }> {
  const { rows, total } = await findCustomers(query.q, query.sort, toSkipTake(query));
  return { rows: rows.map(toCustomerListItem), meta: toPageMeta(query, total) };
}

/** One customer with their addresses and latest orders; admins aren't customers. */
export async function getCustomer(id: string): Promise<AdminCustomer> {
  const row = await findCustomerById(id);
  if (!row) throw new AppError('NOT_FOUND', 404, 'Customer not found');
  const [addresses, orders] = await Promise.all([
    listAddresses(id),
    listAdminOrders({
      customerId: id,
      sort: 'createdAt:desc',
      page: 1,
      pageSize: RECENT_ORDERS_LIMIT,
    }),
  ]);
  return { ...toCustomerListItem(row), addresses, recentOrders: orders.rows };
}
