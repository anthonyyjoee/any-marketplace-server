import { AppError } from '@/lib/errors/app-error';
import { toPageMeta, toSkipTake } from '@/lib/pagination';
import type { PageMeta } from '@/lib/pagination';
import { DAY_MS, jakartaDayStart } from '@/lib/store-time';
import { getAuditTrail } from '@/modules/audit/audit.service';
import { getDownloadAllowances } from '@/modules/downloads/downloads.service';

import type { PackingSlip } from './orders.admin.actions.schemas';
import { toAdminOrder, toAdminOrderListItem, toPackingSlip } from './orders.admin.mapper';
import { findAdminOrders } from './orders.admin.repository';
import type { AdminOrder, AdminOrderListItem, ListAdminOrdersQuery } from './orders.admin.schemas';
import { findRefundsOfOrder } from './orders.refunds.repository';
import type { OrderWithItems } from './orders.repository';
import { findOrderWithItemsByNumber } from './orders.repository';

/** Orders for the admin's list (ADM-4); `from` and `to` are whole days in Jakarta time. */
export async function listAdminOrders(
  query: ListAdminOrdersQuery,
): Promise<{ rows: AdminOrderListItem[]; meta: PageMeta }> {
  const { q, status, type, from, to, customerId, sort } = query;
  const { rows, total } = await findAdminOrders(
    {
      q,
      status,
      type,
      from: from ? jakartaDayStart(from) : undefined,
      before: to ? new Date(jakartaDayStart(to).getTime() + DAY_MS) : undefined,
      userId: customerId,
    },
    sort,
    toSkipTake(query),
  );
  return { rows: rows.map(toAdminOrderListItem), meta: toPageMeta(query, total) };
}

async function findOrFail(number: string): Promise<OrderWithItems> {
  const order = await findOrderWithItemsByNumber(number);
  if (!order) throw new AppError('NOT_FOUND', 404, 'Order not found');
  return order;
}

/** One order with everything the admin needs, and its history; 404 when there is none. */
export async function getAdminOrder(number: string): Promise<AdminOrder> {
  const order = await findOrFail(number);
  const [history, refunds, downloads] = await Promise.all([
    getAuditTrail('order', order.id),
    findRefundsOfOrder(order.id),
    getDownloadAllowances(order.id),
  ]);
  return toAdminOrder(order, history, refunds, downloads);
}

/** Statuses an order can be packed in: paid for, and not yet gone or given up. */
const PACKABLE = new Set(['paid', 'processing', 'shipped']);

/**
 * What goes in the parcel and where it goes; 409 INVALID_STATUS_TRANSITION for an order with
 * nothing to ship or that isn't waiting to go out.
 */
export async function getPackingSlip(number: string): Promise<PackingSlip> {
  const order = await findOrFail(number);
  const slip = PACKABLE.has(order.status) ? toPackingSlip(order) : null;
  if (!slip) {
    throw new AppError('INVALID_STATUS_TRANSITION', 409, 'Nothing to pack for this order', {
      from: order.status,
    });
  }
  return slip;
}
