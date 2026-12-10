import type { Transaction } from '@/lib/db';
import { AppError } from '@/lib/errors/app-error';
import type { Locale } from '@/lib/localized';
import { toApiAmount } from '@/lib/money';
import { toPageMeta, toSkipTake } from '@/lib/pagination';
import type { PageMeta, Pagination } from '@/lib/pagination';

import {
  toCustomerOrder,
  toCustomerOrderListItem,
  toExportedOrder,
} from './orders.customer.mapper';
import type {
  CustomerOrder,
  CustomerOrderListItem,
  ExportedOrder,
  OrderStatus,
} from './orders.customer.schemas';
import {
  countOpenOrdersOfUser,
  findOrdersOfUser,
  findOrdersOfUserWithItems,
} from './orders.repository';
import { readOrderStatusToken } from './orders.status-token';
import { getOrderSummaryByNumber } from './orders.summary';

/** A page of the customer's orders, newest first (ACC-2). */
export async function listMyOrders(
  userId: string,
  query: Pagination & { locale: Locale },
): Promise<{ rows: CustomerOrderListItem[]; meta: PageMeta }> {
  const { rows, total } = await findOrdersOfUser(userId, toSkipTake(query));
  return {
    rows: rows.map((row) => toCustomerOrderListItem(row, query.locale)),
    meta: toPageMeta(query, total),
  };
}

/** Whether the customer has an order still in progress (unpaid, paid, shipping or delivered). */
export async function hasOpenOrders(tx: Transaction, userId: string): Promise<boolean> {
  return (await countOpenOrdersOfUser(tx, userId)) > 0;
}

/** Every order of the customer, oldest first, for their data export. */
export async function exportMyOrders(userId: string, locale: Locale): Promise<ExportedOrder[]> {
  const orders = await findOrdersOfUserWithItems(userId);
  return orders.map((order) => toExportedOrder(order, locale));
}

/** One of the customer's orders; NOT_FOUND for another's, so its existence isn't given away. */
export async function getMyOrder(
  userId: string,
  number: string,
  locale: Locale,
): Promise<CustomerOrder> {
  const order = await getOrderSummaryByNumber(number);
  if (!order || order.userId !== userId) throw new AppError('NOT_FOUND', 404, 'Order not found');
  return toCustomerOrder(order, locale);
}

/** A guest's order, by its number and the email it was placed with (ACC-3). */
export async function lookupOrder(
  { number, email }: { number: string; email: string },
  locale: Locale,
): Promise<CustomerOrder> {
  const order = await getOrderSummaryByNumber(number);
  // One answer for a wrong number and a wrong email, so neither can be told apart.
  if (!order || order.email.toLowerCase() !== email.toLowerCase()) {
    throw new AppError('NOT_FOUND', 404, 'Order not found');
  }
  return toCustomerOrder(order, locale);
}

/** Where an order stands, for the holder of its status token (CHK-4, CHK-5). */
export async function getOrderStatus(token: string): Promise<OrderStatus> {
  const number = readOrderStatusToken(token);
  const order = number ? await getOrderSummaryByNumber(number) : null;
  if (!order) throw new AppError('NOT_FOUND', 404, 'Order not found');
  const unpaid = order.status === 'pending_payment';
  return {
    number: order.number,
    status: order.status,
    total: toApiAmount(order.total),
    paidAt: order.paidAt?.toISOString() ?? null,
    checkoutUrl: unpaid ? (order.payment?.checkoutUrl ?? null) : null,
    expiresAt: unpaid ? (order.payment?.expiresAt?.toISOString() ?? null) : null,
  };
}
