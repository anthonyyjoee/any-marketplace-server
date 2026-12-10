import type { OrderStatus } from '@/generated/prisma/client';

import { ADMIN_SET_STATUSES } from './orders.constants';
import type { AdminSetStatus } from './orders.constants';

/**
 * Where an order can go from each status. A paid order may ship without a processing step first.
 * Paid orders aren't cancelled: their money goes back, so they are refunded. A shipped order is
 * complete once delivered, or a week after it shipped when nobody said (`completeShippedOrders`). An order with only digital items goes from paid straight to completed
 * (DIG-4). Cancelled and refunded are final; the one exception is a payment that arrives after
 * the order was cancelled, which `applyPaymentUpdate` handles on its own.
 */
export const ORDER_TRANSITIONS: Readonly<Record<OrderStatus, readonly OrderStatus[]>> = {
  pending_payment: ['paid', 'cancelled'],
  paid: ['processing', 'shipped', 'completed', 'refunded'],
  processing: ['shipped', 'refunded'],
  shipped: ['delivered', 'completed', 'refunded'],
  delivered: ['completed', 'refunded'],
  completed: ['refunded'],
  cancelled: [],
  refunded: [],
};

export function canMoveOrder(from: OrderStatus, to: OrderStatus): boolean {
  return ORDER_TRANSITIONS[from].includes(to);
}

/**
 * Where the admin can move an order with `PATCH …/status`: an order with something to ship is
 * only complete once it has gone out, so not straight from paid.
 */
export function adminNextStatuses(
  from: OrderStatus,
  hasSomethingToShip: boolean,
): AdminSetStatus[] {
  return ADMIN_SET_STATUSES.filter(
    (to) =>
      canMoveOrder(from, to) && !(to === 'completed' && from === 'paid' && hasSomethingToShip),
  );
}

/** Whether the order can be handed to a courier now: it has something to ship and is paid for. */
export function canShipOrder(status: OrderStatus, hasSomethingToShip: boolean): boolean {
  return hasSomethingToShip && canMoveOrder(status, 'shipped');
}
