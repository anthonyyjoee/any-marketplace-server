import type { Prisma } from '@/generated/prisma/client';
import type { Transaction } from '@/lib/db';
import { toPageMeta, toSkipTake } from '@/lib/pagination';
import type { PageMeta } from '@/lib/pagination';
import { DAY_MS, jakartaDayStart } from '@/lib/store-time';

import {
  findAuditLogs,
  findAuditTrail,
  findOrderNumbers,
  findVariantSkus,
  insertAuditLog,
} from './audit.repository';
import type { AuditLogRow, AuditTrailRow } from './audit.repository';
import type {
  AUDIT_ACTIONS,
  AUDIT_ENTITIES,
  AuditLogItem,
  ListAuditLogsQuery,
} from './audit.schemas';

/**
 * A change to a price, stock or order status, or a refund: who made it, and the values before and
 * after.
 */
export type AuditEntry = {
  /** Null for changes made by the system (jobs, payment callbacks). */
  actorId: string | null;
  entity: (typeof AUDIT_ENTITIES)[number];
  entityId: string;
  action: (typeof AUDIT_ACTIONS)[number];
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

const idsOf = (rows: AuditLogRow[], entity: AuditEntry['entity']) => [
  ...new Set(rows.filter((row) => row.entity === entity).map((row) => row.entityId)),
];

/** Every recorded change, newest first, for the admin's audit log (ADM-7). */
export async function listAuditLogs(
  query: ListAuditLogsQuery,
): Promise<{ rows: AuditLogItem[]; meta: PageMeta }> {
  const { entity, entityId, action, actorId, from, to } = query;
  const { rows, total } = await findAuditLogs(
    {
      entity,
      entityId,
      action,
      actorId,
      from: from ? jakartaDayStart(from) : undefined,
      before: to ? new Date(jakartaDayStart(to).getTime() + DAY_MS) : undefined,
    },
    toSkipTake(query),
  );
  const [numbers, skus] = await Promise.all([
    findOrderNumbers(idsOf(rows, 'order')),
    findVariantSkus(idsOf(rows, 'product_variant')),
  ]);
  const labels: Record<string, Map<string, string>> = { order: numbers, product_variant: skus };
  return {
    rows: rows.map((row) => ({
      id: row.id,
      entity: row.entity,
      entityId: row.entityId,
      label: labels[row.entity]?.get(row.entityId) ?? null,
      action: row.action,
      before: asObject(row.before),
      after: asObject(row.after),
      actor: row.actor,
      at: row.createdAt.toISOString(),
    })),
    meta: toPageMeta(query, total),
  };
}
