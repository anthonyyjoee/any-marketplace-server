import type { OrderStatus } from '@/generated/prisma/client';

/**
 * Where an order can go from each status. Paid orders aren't cancelled: their money goes back,
 * so they are refunded. An order with only digital items goes from paid straight to completed
 * (DIG-4). Cancelled and refunded are final; the one exception is a payment that arrives after
 * the order was cancelled, which `applyPaymentUpdate` handles on its own.
 */
export const ORDER_TRANSITIONS: Readonly<Record<OrderStatus, readonly OrderStatus[]>> = {
  pending_payment: ['paid', 'cancelled'],
  paid: ['processing', 'completed', 'refunded'],
  processing: ['shipped', 'refunded'],
  shipped: ['delivered', 'refunded'],
  delivered: ['completed', 'refunded'],
  completed: ['refunded'],
  cancelled: [],
  refunded: [],
};

export function canMoveOrder(from: OrderStatus, to: OrderStatus): boolean {
  return ORDER_TRANSITIONS[from].includes(to);
}
