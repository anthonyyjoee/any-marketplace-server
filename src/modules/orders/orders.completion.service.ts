import { prisma } from '@/lib/db';
import type { Transaction } from '@/lib/db';
import { logger } from '@/lib/logger';
import { recordAudit } from '@/modules/audit/audit.service';

import { COMPLETE_AFTER_DAYS, COMPLETION_BATCH_SIZE } from './orders.constants';
import { findShippedOrdersBefore, lockOrder, updateOrder } from './orders.repository';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Completes one order if it is still shipped or delivered; false when it moved on meanwhile. */
async function completeIn(tx: Transaction, orderId: string, now: Date): Promise<boolean> {
  const order = await lockOrder(tx, orderId);
  if (order?.status !== 'shipped' && order?.status !== 'delivered') return false;
  await updateOrder(tx, orderId, { status: 'completed', completedAt: now });
  await recordAudit(tx, {
    actorId: null,
    entity: 'order',
    entityId: orderId,
    action: 'status.update',
    before: { status: order.status },
    after: { status: 'completed', reason: `${COMPLETE_AFTER_DAYS} days after shipping` },
  });
  return true;
}

/**
 * Completes orders shipped more than 7 days ago that nobody marked otherwise; returns how many.
 * Safe to run twice, and a run catches up on every order a missed run left behind.
 */
export async function completeShippedOrders(now = new Date()): Promise<number> {
  const shippedBefore = new Date(now.getTime() - COMPLETE_AFTER_DAYS * DAY_MS);
  let completed = 0;
  let batch: string[];
  do {
    batch = await findShippedOrdersBefore(shippedBefore, COMPLETION_BATCH_SIZE);
    for (const id of batch) {
      if (await prisma.$transaction((tx) => completeIn(tx, id, now))) completed += 1;
    }
  } while (batch.length === COMPLETION_BATCH_SIZE);
  if (completed > 0) logger.info({ completed }, 'completed shipped orders');
  return completed;
}
