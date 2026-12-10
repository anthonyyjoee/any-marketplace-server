import type { Localized } from '@/lib/localized';
import { toApiAmount } from '@/lib/money';
import type { AuditTrailEntry } from '@/modules/audit/audit.service';
import type { DownloadAllowance } from '@/modules/downloads/downloads.service';

import type { PackingSlip } from './orders.admin.actions.schemas';
import type { AdminOrderListRow } from './orders.admin.repository';
import type { AdminOrder, AdminOrderListItem } from './orders.admin.schemas';
import type { OrderContents } from './orders.constants';
import type { RefundRow } from './orders.refunds.repository';
import type { OrderWithItems } from './orders.repository';
import type { ShippingAddressSnapshot } from './orders.service';
import { adminNextStatuses, canMoveOrder, canShipOrder } from './orders.status';
import type { OrderSummaryItem } from './orders.summary';

const iso = (date: Date | null): string | null => date?.toISOString() ?? null;

function contentsOf(items: { type: 'physical' | 'digital' }[]): OrderContents {
  const hasPhysical = items.some((item) => item.type === 'physical');
  const hasDigital = items.some((item) => item.type === 'digital');
  if (hasPhysical && hasDigital) return 'mixed';
  return hasPhysical ? 'physical' : 'digital';
}

export function toAdminOrderListItem(row: AdminOrderListRow): AdminOrderListItem {
  return {
    number: row.number,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    paidAt: iso(row.paidAt),
    customer: { name: row.name, email: row.email, isGuest: row.userId === null },
    total: toApiAmount(row.total),
    itemCount: row.items.reduce((sum, item) => sum + item.quantity, 0),
    contents: contentsOf(row.items),
  };
}

function toShipping(order: OrderWithItems): AdminOrder['shipping'] {
  // The snapshot the API wrote itself at checkout.
  const address = order.shippingAddress as ShippingAddressSnapshot | null;
  if (!address) return null;
  const { recipient, phone, line, subdistrict, district, city, province, postalCode } = address;
  return {
    address: { recipient, phone, line, subdistrict, district, city, province, postalCode },
    courier: order.courier,
    service: order.courierService,
    trackingNo: order.trackingNo,
  };
}

function toPayment(order: OrderWithItems): AdminOrder['payment'] {
  const [payment] = order.payments;
  if (!payment) return null;
  return {
    provider: payment.provider,
    status: payment.status,
    method: payment.method,
    amount: toApiAmount(payment.amount),
    paidAt: iso(payment.paidAt),
    checkoutUrl: payment.checkoutUrl,
    expiresAt: iso(payment.expiresAt),
  };
}

function toRefunds(order: OrderWithItems, refunds: RefundRow[]) {
  const [payment] = order.payments;
  const paid = payment?.status === 'paid' ? payment.amount : 0n;
  const counted = refunds.filter((refund) => refund.status !== 'failed');
  const refundable = paid - counted.reduce((sum, refund) => sum + refund.amount, 0n);
  return {
    refunds: refunds.map((refund) => ({
      ...refund,
      amount: toApiAmount(refund.amount),
      createdAt: refund.createdAt.toISOString(),
    })),
    refundable: toApiAmount(refundable),
    canRefund: refundable > 0n && canMoveOrder(order.status, 'refunded'),
  };
}

function toDownloads(allowance: DownloadAllowance | undefined) {
  return allowance
    ? { used: allowance.used, max: allowance.max, lastAt: iso(allowance.lastAt) }
    : null;
}

/** The order as the admin sees it: everything, in both languages, with its history. */
export function toAdminOrder(
  order: OrderWithItems,
  history: AuditTrailEntry[],
  refunds: RefundRow[],
  downloads: Map<string, DownloadAllowance> = new Map(),
): AdminOrder {
  const hasSomethingToShip = order.items.some((item) => item.type === 'physical');
  return {
    number: order.number,
    status: order.status,
    locale: order.locale,
    createdAt: order.createdAt.toISOString(),
    paidAt: iso(order.paidAt),
    shippedAt: iso(order.shippedAt),
    completedAt: iso(order.completedAt),
    cancelledAt: iso(order.cancelledAt),
    customer: { userId: order.userId, name: order.name, email: order.email, phone: order.phone },
    items: order.items.map((item) => ({
      id: item.id,
      productId: item.productId,
      type: item.type,
      // Snapshots written at checkout.
      name: item.nameSnapshot as Localized,
      options: item.optionsSnapshot as OrderSummaryItem['options'],
      sku: item.skuSnapshot,
      price: toApiAmount(item.priceSnapshot),
      quantity: item.quantity,
      total: toApiAmount(item.priceSnapshot * BigInt(item.quantity)),
      weightG: item.weightGSnapshot,
      downloads: toDownloads(downloads.get(item.id)),
    })),
    subtotal: toApiAmount(order.subtotal),
    shippingCost: toApiAmount(order.shippingCost),
    total: toApiAmount(order.total),
    shipping: toShipping(order),
    payment: toPayment(order),
    notes: order.notes,
    nextStatuses: adminNextStatuses(order.status, hasSomethingToShip),
    canShip: canShipOrder(order.status, hasSomethingToShip),
    canCancel: order.status === 'pending_payment',
    ...toRefunds(order, refunds),
    history: history.map((entry) => ({ ...entry, at: entry.at.toISOString() })),
  };
}

/** The parcel: its physical items and where it goes; null for an order with nothing to ship. */
export function toPackingSlip(order: OrderWithItems): PackingSlip | null {
  const shipping = toShipping(order);
  if (!shipping) return null;
  const items = order.items
    .filter((item) => item.type === 'physical')
    .map((item) => ({
      name: item.nameSnapshot as Localized,
      options: item.optionsSnapshot as OrderSummaryItem['options'],
      sku: item.skuSnapshot,
      quantity: item.quantity,
      weightG: item.weightGSnapshot,
    }));
  return {
    number: order.number,
    createdAt: order.createdAt.toISOString(),
    shipTo: shipping.address,
    courier: shipping.courier,
    service: shipping.service,
    trackingNo: shipping.trackingNo,
    items,
    totalWeightG: items.reduce((sum, item) => sum + (item.weightG ?? 0) * item.quantity, 0),
    notes: order.notes,
  };
}
