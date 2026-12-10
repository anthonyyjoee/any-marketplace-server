import type { Prisma } from '@/generated/prisma/client';
import type { Transaction } from '@/lib/db';

import { findAuditTrail, insertAuditLog } from './audit.repository';
import type { AuditTrailRow } from './audit.repository';

/**
 * A change to a price, stock or order status, or a refund: who made it, and the values before and
 * after.
 */
export type AuditEntry = {
  /** Null for changes made by the system (jobs, payment callbacks). */
  actorId: string | null;
  entity: 'product_variant' | 'order';
  entityId: string;
  action: 'price.update' | 'stock.update' | 'status.update' | 'refund.create';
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

/** A recorded change, as a history shows it; `actor` is null for the system. */
export type AuditTrailEntry = {
  action: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  actor: { id: string; name: string | null } | null;
  at: Date;
};

const asObject = (value: AuditTrailRow['before']): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? value : null;

/** Every recorded change to one entity, oldest first. */
export async function getAuditTrail(
  entity: AuditEntry['entity'],
  entityId: string,
): Promise<AuditTrailEntry[]> {
  const rows = await findAuditTrail(entity, entityId);
  return rows.map((row) => ({
    action: row.action,
    before: asObject(row.before),
    after: asObject(row.after),
    actor: row.actor,
    at: row.createdAt,
  }));
}
