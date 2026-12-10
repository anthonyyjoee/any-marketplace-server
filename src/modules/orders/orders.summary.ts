import type { OrderStatus } from '@/generated/prisma/client';
import type { Locale, Localized } from '@/lib/localized';

import { findOrderWithItems, findOrderWithItemsByNumber } from './orders.repository';
import type { OrderWithItems } from './orders.repository';
import type { ShippingAddressSnapshot } from './orders.service';

export type OrderSummaryItem = {
  id: string;
  type: 'physical' | 'digital';
  name: Localized;
  options: { name: Localized; value: Localized }[];
  sku: string;
  /** Whole rupiah per unit. */
  price: bigint;
  quantity: number;
};

/** An order as emails and invoices show it, with what was bought as it was at checkout. */
export type OrderSummary = {
  id: string;
  number: string;
  status: OrderStatus;
  locale: Locale;
  userId: string | null;
  email: string;
  name: string;
  phone: string;
  subtotal: bigint;
  shippingCost: bigint;
  total: bigint;
  shippingAddress: ShippingAddressSnapshot | null;
  courier: string | null;
  courierService: string | null;
  trackingNo: string | null;
  createdAt: Date;
  paidAt: Date | null;
  shippedAt: Date | null;
  completedAt: Date | null;
  cancelledAt: Date | null;
  items: OrderSummaryItem[];
  payment: { checkoutUrl: string | null; expiresAt: Date | null; method: string | null } | null;
};

export function toOrderSummary(order: OrderWithItems): OrderSummary {
  const [payment] = order.payments;
  return {
    id: order.id,
    number: order.number,
    status: order.status,
    locale: order.locale,
    userId: order.userId,
    email: order.email,
    name: order.name,
    phone: order.phone,
    subtotal: order.subtotal,
    shippingCost: order.shippingCost,
    total: order.total,
    // Snapshots the API wrote itself at checkout.
    shippingAddress: order.shippingAddress as ShippingAddressSnapshot | null,
    courier: order.courier,
    courierService: order.courierService,
    trackingNo: order.trackingNo,
    createdAt: order.createdAt,
    paidAt: order.paidAt,
    shippedAt: order.shippedAt,
    completedAt: order.completedAt,
    cancelledAt: order.cancelledAt,
    items: order.items.map((item) => ({
      id: item.id,
      type: item.type,
      name: item.nameSnapshot as Localized,
      options: item.optionsSnapshot as OrderSummaryItem['options'],
      sku: item.skuSnapshot,
      price: item.priceSnapshot,
      quantity: item.quantity,
    })),
    payment: payment
      ? { checkoutUrl: payment.checkoutUrl, expiresAt: payment.expiresAt, method: payment.method }
      : null,
  };
}

/** The order with its items and latest payment, or null when there is none. */
export async function getOrderSummary(orderId: string): Promise<OrderSummary | null> {
  const order = await findOrderWithItems(orderId);
  return order && toOrderSummary(order);
}

export async function getOrderSummaryByNumber(number: string): Promise<OrderSummary | null> {
  const order = await findOrderWithItemsByNumber(number);
  return order && toOrderSummary(order);
}
