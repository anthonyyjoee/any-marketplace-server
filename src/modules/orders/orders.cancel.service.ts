import { prisma } from '@/lib/db';
import type { Transaction } from '@/lib/db';
import { recordAudit } from '@/modules/audit/audit.service';
import { returnStock } from '@/modules/products/products.stock.service';

import {
  findHeldReservations,
  lockOrder,
  markReservationsReleased,
  updateOrder,
} from './orders.repository';

/**
 * Cancels an order still waiting for payment and gives its held stock back (CHK-5), in the
 * caller's transaction, with an audit record. Safe to run twice: an order no longer pending is
 * left as it is, and false comes back.
 */
export async function cancelUnpaidOrderIn(
  tx: Transaction,
  orderId: string,
  actorId: string | null,
  now: Date,
): Promise<boolean> {
  const order = await lockOrder(tx, orderId);
  if (order?.status !== 'pending_payment') return false;
  await updateOrder(tx, orderId, { status: 'cancelled', cancelledAt: now });
  await recordAudit(tx, {
    actorId,
    entity: 'order',
    entityId: orderId,
    action: 'status.update',
    before: { status: 'pending_payment' },
    after: { status: 'cancelled' },
  });
  const held = await findHeldReservations(tx, orderId);
  await returnStock(tx, held, { actorId, orderNumber: order.number });
  await markReservationsReleased(
    tx,
    held.map((reservation) => reservation.id),
    now,
  );
  return true;
}

/** Cancels an order still waiting for payment, in a transaction of its own; see above. */
export async function cancelUnpaidOrder(
  orderId: string,
  actorId: string | null = null,
  now = new Date(),
): Promise<boolean> {
  return prisma.$transaction((tx) => cancelUnpaidOrderIn(tx, orderId, actorId, now));
}
