import type { Prisma } from '@/generated/prisma/client';
import type { Transaction } from '@/lib/db';

import { insertAuditLog } from './audit.repository';

/** A change to a price, stock or order status: who made it, and the values before and after. */
export type AuditEntry = {
  /** Null for changes made by the system (jobs, payment callbacks). */
  actorId: string | null;
  entity: 'product_variant' | 'order';
  entityId: string;
  action: 'price.update' | 'stock.update' | 'status.update';
  before: Prisma.InputJsonObject;
  after: Prisma.InputJsonObject;
};

/**
 * Records a change in the audit log (ADM-7). Pass the transaction that makes the change, so the
 * record and the change are saved together or not at all.
 */
export function recordAudit(tx: Transaction, entry: AuditEntry): Promise<void> {
  return insertAuditLog(tx, entry);
}
