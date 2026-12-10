import { AppError } from '@/lib/errors/app-error';
import { toPageMeta, toSkipTake } from '@/lib/pagination';
import type { PageMeta } from '@/lib/pagination';
import { getAuditTrail } from '@/modules/audit/audit.service';

import { toAdminOrder, toAdminOrderListItem } from './orders.admin.mapper';
import { findAdminOrders } from './orders.admin.repository';
import type { AdminOrder, AdminOrderListItem, ListAdminOrdersQuery } from './orders.admin.schemas';
import { findOrderWithItemsByNumber } from './orders.repository';

/** The start of a Jakarta day (UTC+7 all year), as an instant. */
function jakartaDayStart(day: string): Date {
  return new Date(`${day}T00:00:00+07:00`);
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Orders for the admin's list (ADM-4); `from` and `to` are whole days in Jakarta time. */
export async function listAdminOrders(
  query: ListAdminOrdersQuery,
): Promise<{ rows: AdminOrderListItem[]; meta: PageMeta }> {
  const { q, status, type, from, to, sort } = query;
  const { rows, total } = await findAdminOrders(
    {
      q,
      status,
      type,
      from: from ? jakartaDayStart(from) : undefined,
      before: to ? new Date(jakartaDayStart(to).getTime() + DAY_MS) : undefined,
    },
    sort,
    toSkipTake(query),
  );
  return { rows: rows.map(toAdminOrderListItem), meta: toPageMeta(query, total) };
}

/** One order with everything the admin needs, and its history; 404 when there is none. */
export async function getAdminOrder(number: string): Promise<AdminOrder> {
  const order = await findOrderWithItemsByNumber(number);
  if (!order) throw new AppError('NOT_FOUND', 404, 'Order not found');
  return toAdminOrder(order, await getAuditTrail('order', order.id));
}
