import type { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/lib/db';
import type { Transaction } from '@/lib/db';

export async function insertAuditLog(
  tx: Transaction,
  data: Prisma.AuditLogUncheckedCreateInput,
): Promise<void> {
  await tx.auditLog.create({ data });
}

const trailEntry = {
  id: true,
  action: true,
  before: true,
  after: true,
  createdAt: true,
  actor: { select: { id: true, name: true } },
} as const satisfies Prisma.AuditLogSelect;

export type AuditTrailRow = Prisma.AuditLogGetPayload<{ select: typeof trailEntry }>;

export async function findAuditTrail(entity: string, entityId: string): Promise<AuditTrailRow[]> {
  return prisma.auditLog.findMany({
    where: { entity, entityId },
    select: trailEntry,
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });
}

export type AuditLogFilters = {
  entity?: string;
  entityId?: string;
  action?: string;
  actorId?: string;
  /** Made at or after this instant. */
  from?: Date;
  /** Made before this instant. */
  before?: Date;
};

const logEntry = {
  ...trailEntry,
  entity: true,
  entityId: true,
} as const satisfies Prisma.AuditLogSelect;

export type AuditLogRow = Prisma.AuditLogGetPayload<{ select: typeof logEntry }>;

/** A page of recorded changes, newest first, with how many match in all. */
export async function findAuditLogs(
  filters: AuditLogFilters,
  page: { skip: number; take: number },
): Promise<{ rows: AuditLogRow[]; total: number }> {
  const { from, before, ...exact } = filters;
  const where: Prisma.AuditLogWhereInput = {
    ...Object.fromEntries(Object.entries(exact).filter(([, value]) => value !== undefined)),
    ...((from ?? before) && {
      createdAt: { ...(from && { gte: from }), ...(before && { lt: before }) },
    }),
  };
  const [rows, total] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      select: logEntry,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      ...page,
    }),
    prisma.auditLog.count({ where }),
  ]);
  return { rows, total };
}

/** Order numbers by order id, for the given ids. */
export async function findOrderNumbers(ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const rows = await prisma.order.findMany({
    where: { id: { in: ids } },
    select: { id: true, number: true },
  });
  return new Map(rows.map((row) => [row.id, row.number]));
}

/** SKUs by variant id, for the given ids. */
export async function findVariantSkus(ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const rows = await prisma.productVariant.findMany({
    where: { id: { in: ids } },
    select: { id: true, sku: true },
  });
  return new Map(rows.map((row) => [row.id, row.sku]));
}
