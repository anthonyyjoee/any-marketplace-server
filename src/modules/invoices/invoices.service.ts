import { AppError } from '@/lib/errors/app-error';
import { getOrderSummaryByNumber } from '@/modules/orders/orders.summary';
import type { OrderSummary } from '@/modules/orders/orders.summary';
import { getStoreSettings } from '@/modules/settings/settings.service';

import { renderInvoice } from './invoices.pdf';

/** An order has an invoice once it is paid, refunded later or not. */
export function hasInvoice(order: Pick<OrderSummary, 'paidAt'>): boolean {
  return order.paidAt !== null;
}

/**
 * The PDF invoice of one of the customer's own paid orders (ACC-2). NOT_FOUND for an order that
 * isn't theirs, so its existence isn't given away, or that isn't paid.
 */
export async function getCustomerInvoice(
  userId: string,
  orderNumber: string,
): Promise<{ filename: string; pdf: Buffer }> {
  const order = await getOrderSummaryByNumber(orderNumber);
  if (!order || order.userId !== userId || !hasInvoice(order)) {
    throw new AppError('NOT_FOUND', 404, 'Invoice not found');
  }
  const { profile } = await getStoreSettings();
  return { filename: `${order.number}.pdf`, pdf: await renderInvoice(order, profile) };
}
