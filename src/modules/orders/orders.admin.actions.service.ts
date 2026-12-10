import { prisma } from '@/lib/db';
import type { Transaction } from '@/lib/db';
import { AppError } from '@/lib/errors/app-error';
import { recordAudit } from '@/modules/audit/audit.service';

import { lockOrderByNumber } from './orders.admin.repository';
import type { LockedOrder } from './orders.admin.repository';
import type { AdminOrder } from './orders.admin.schemas';
import { getAdminOrder } from './orders.admin.service';
import type { AdminSetStatus } from './orders.constants';
import { countPhysicalItems, updateOrder } from './orders.repository';
import { adminNextStatuses } from './orders.status';

async function lockOrFail(tx: Transaction, number: string): Promise<LockedOrder> {
  const order = await lockOrderByNumber(tx, number);
  if (!order) throw new AppError('NOT_FOUND', 404, 'Order not found');
  return order;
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
  return getAdminOrder(number);
}
