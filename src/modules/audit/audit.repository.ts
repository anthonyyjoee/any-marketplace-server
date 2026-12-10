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
