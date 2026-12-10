import { prisma } from '@/lib/db';
import type { Transaction } from '@/lib/db';
import { AppError } from '@/lib/errors/app-error';
import { recordAudit } from '@/modules/audit/audit.service';
import { resetDownloadAllowance } from '@/modules/downloads/downloads.service';
import { queueOrderEmail } from '@/modules/emails/emails.service';
import { getShipping } from '@/providers/shipping/shipping';

import type { ShipOrderInput } from './orders.admin.actions.schemas';
import { lockOrderByNumber } from './orders.admin.repository';
import type { LockedOrder } from './orders.admin.repository';
import type { AdminOrder } from './orders.admin.schemas';
import { getAdminOrder } from './orders.admin.service';
import { cancelUnpaidOrderIn } from './orders.cancel.service';
import type { AdminSetStatus } from './orders.constants';
import { countPhysicalItems, updateOrder } from './orders.repository';
import { adminNextStatuses, canShipOrder } from './orders.status';

async function lockOrFail(tx: Transaction, number: string): Promise<LockedOrder> {
  const order = await lockOrderByNumber(tx, number);
  if (!order) throw new AppError('NOT_FOUND', 404, 'Order not found');
  return order;
}

/** The status change itself: checked, saved and audit-logged in one transaction. */
async function moveOrder(
  number: string,
  to: AdminSetStatus,
  actorId: string,
  now: Date,
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const order = await lockOrFail(tx, number);
    const hasSomethingToShip = (await countPhysicalItems(tx, order.id)) > 0;
    if (!adminNextStatuses(order.status, hasSomethingToShip).includes(to)) {
      throw new AppError('INVALID_STATUS_TRANSITION', 409, `Order can't go to ${to}`, {
        from: order.status,
        to,
      });
    }
    await updateOrder(tx, order.id, {
      status: to,
      ...(to === 'completed' && { completedAt: now }),
    });
    await recordAudit(tx, {
      actorId,
      entity: 'order',
      entityId: order.id,
      action: 'status.update',
      before: { status: order.status },
      after: { status: to },
    });
  });
}

/**
 * Moves an order to processing, delivered or completed, with an audit record in the same
 * transaction; 409 INVALID_STATUS_TRANSITION when its status doesn't allow it.
 */
export async function changeOrderStatus(
  number: string,
  to: AdminSetStatus,
  actorId: string,
  now = new Date(),
): Promise<AdminOrder> {
  await moveOrder(number, to, actorId, now);
  return getAdminOrder(number);
}

export type BulkStatusResult = {
  number: string;
  result: 'changed' | 'not_found' | 'invalid_transition';
};

/**
 * Moves several orders to the same status (ADM-4), each in its own transaction with its own audit
 * record: one that can't move is reported and the rest still go. Results follow the given order.
 */
export async function changeOrdersStatus(
  numbers: string[],
  to: AdminSetStatus,
  actorId: string,
  now = new Date(),
): Promise<BulkStatusResult[]> {
  const results: BulkStatusResult[] = [];
  // One at a time: each locks its order, and a batch stays well within the connection pool.
  for (const number of numbers) {
    try {
      await moveOrder(number, to, actorId, now);
      results.push({ number, result: 'changed' });
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      if (error.code === 'NOT_FOUND') results.push({ number, result: 'not_found' });
      else if (error.code === 'INVALID_STATUS_TRANSITION') {
        results.push({ number, result: 'invalid_transition' });
      } else throw error;
    }
  }
  return results;
}

function checkCourier(courier: string | undefined): void {
  if (courier === undefined) return;
  if (getShipping().couriers.some((known) => known.code === courier)) return;
  throw new AppError('VALIDATION_ERROR', 400, 'Unknown courier', [
    { path: 'body.courier', message: 'Unknown courier' },
  ]);
}

/**
 * Hands a paid or processing order to the courier (SHP-3): saves the tracking number (and the
 * courier, when it isn't the one chosen at checkout), marks it shipped with an audit record and
 * queues the shipped email, all in one transaction.
 */
export async function shipOrder(
  number: string,
  input: ShipOrderInput,
  actorId: string,
  now = new Date(),
): Promise<AdminOrder> {
  checkCourier(input.courier);
  await prisma.$transaction(async (tx) => {
    const order = await lockOrFail(tx, number);
    const hasSomethingToShip = (await countPhysicalItems(tx, order.id)) > 0;
    if (!canShipOrder(order.status, hasSomethingToShip)) {
      throw new AppError('INVALID_STATUS_TRANSITION', 409, 'Order can’t be shipped', {
        from: order.status,
        to: 'shipped',
      });
    }
    const courier = input.courier && {
      courier: input.courier,
      courierService: input.service ?? null,
    };
    await updateOrder(tx, order.id, {
      status: 'shipped',
      shippedAt: now,
      trackingNo: input.trackingNo,
      ...(input.service && { courierService: input.service }),
      ...courier,
    });
    await recordAudit(tx, {
      actorId,
      entity: 'order',
      entityId: order.id,
      action: 'status.update',
      before: { status: order.status },
      after: {
        status: 'shipped',
        trackingNo: input.trackingNo,
        ...(input.courier && { courier: input.courier }),
      },
    });
    await queueOrderEmail('order.shipped', order.id, tx);
  });
  return getAdminOrder(number);
}

/** Replaces the order's internal notes; an empty text removes them. */
export async function saveOrderNotes(number: string, notes: string): Promise<AdminOrder> {
  await prisma.$transaction(async (tx) => {
    const order = await lockOrFail(tx, number);
    await updateOrder(tx, order.id, { notes: notes === '' ? null : notes });
  });
  return getAdminOrder(number);
}

/**
 * Cancels an order still waiting for payment and gives its stock back, recording the admin who
 * did it; 409 INVALID_STATUS_TRANSITION for any other order (a paid one is refunded instead).
 */
export async function cancelOrder(
  number: string,
  actorId: string,
  now = new Date(),
): Promise<AdminOrder> {
  await prisma.$transaction(async (tx) => {
    const order = await lockOrFail(tx, number);
    if (!(await cancelUnpaidOrderIn(tx, order.id, actorId, now))) {
      throw new AppError('INVALID_STATUS_TRANSITION', 409, 'Only unpaid orders can be cancelled', {
        from: order.status,
        to: 'cancelled',
      });
    }
  });
  return getAdminOrder(number);
}

/**
 * Gives a file item all its downloads back (DIG-2), say for a customer who lost the file, with an
 * audit record in the same transaction. NOT_FOUND when the item isn't the order's or has no
 * downloads (not a file, or the order isn't paid).
 */
export async function resetItemDownloads(
  number: string,
  itemId: string,
  actorId: string,
): Promise<AdminOrder> {
  await prisma.$transaction(async (tx) => {
    const order = await lockOrFail(tx, number);
    const reset = await resetDownloadAllowance(tx, order.id, itemId);
    if (!reset) throw new AppError('NOT_FOUND', 404, 'This item has no downloads');
    await recordAudit(tx, {
      actorId,
      entity: 'order',
      entityId: order.id,
      action: 'download.reset',
      before: { itemId, used: reset.used },
      after: { itemId, used: 0 },
    });
  });
  return getAdminOrder(number);
}
