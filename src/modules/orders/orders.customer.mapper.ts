import type { Locale, Localized } from '@/lib/localized';
import { toApiAmount } from '@/lib/money';

import type {
  CustomerOrder,
  CustomerOrderListItem,
  ExportedOrder,
} from './orders.customer.schemas';
import type { OrderListRow, OrderWithItems } from './orders.repository';
import { toOrderSummary } from './orders.summary';
import type { OrderSummary } from './orders.summary';

const iso = (date: Date | null): string | null => date?.toISOString() ?? null;

export function toCustomerOrderListItem(row: OrderListRow, locale: Locale): CustomerOrderListItem {
  const first = row.items[0];
  return {
    number: row.number,
    status: row.status,
    total: toApiAmount(row.total),
    itemCount: row.items.reduce((sum, item) => sum + item.quantity, 0),
    // The order's own snapshot, written at checkout.
    firstItemName: first ? (first.nameSnapshot as Localized)[locale] : '',
    createdAt: row.createdAt.toISOString(),
  };
}

/** The order as its customer sees it, in their language; for the account and guest lookup. */
export function toCustomerOrder(order: OrderSummary, locale: Locale): CustomerOrder {
  const address = order.shippingAddress;
  const unpaid = order.status === 'pending_payment';
  return {
    number: order.number,
    status: order.status,
    createdAt: order.createdAt.toISOString(),
    paidAt: iso(order.paidAt),
    shippedAt: iso(order.shippedAt),
    completedAt: iso(order.completedAt),
    cancelledAt: iso(order.cancelledAt),
    items: order.items.map((item) => ({
      type: item.type,
      name: item.name[locale],
      options: item.options.map((option) => ({
        name: option.name[locale],
        value: option.value[locale],
      })),
      sku: item.sku,
      price: toApiAmount(item.price),
      quantity: item.quantity,
      total: toApiAmount(item.price * BigInt(item.quantity)),
    })),
    subtotal: toApiAmount(order.subtotal),
    shippingCost: toApiAmount(order.shippingCost),
    total: toApiAmount(order.total),
    shipping: address
      ? {
          address: {
            recipient: address.recipient,
            phone: address.phone,
            line: address.line,
            subdistrict: address.subdistrict,
            district: address.district,
            city: address.city,
            province: address.province,
            postalCode: address.postalCode,
          },
          courier: order.courier,
          service: order.courierService,
          trackingNo: order.trackingNo,
        }
      : null,
    payment: order.payment
      ? {
          method: order.payment.method,
          checkoutUrl: unpaid ? order.payment.checkoutUrl : null,
          expiresAt: unpaid ? iso(order.payment.expiresAt) : null,
        }
      : null,
    invoiceAvailable: order.paidAt !== null,
  };
}

/** The order as the customer's data export holds it: contact details and every payment too. */
export function toExportedOrder(order: OrderWithItems, locale: Locale): ExportedOrder {
  return {
    ...toCustomerOrder(toOrderSummary(order), locale),
    contact: { name: order.name, email: order.email, phone: order.phone },
    payments: order.payments.map((payment) => ({
      status: payment.status,
      method: payment.method,
      amount: toApiAmount(payment.amount),
      createdAt: payment.createdAt.toISOString(),
      paidAt: iso(payment.paidAt),
    })),
  };
}
