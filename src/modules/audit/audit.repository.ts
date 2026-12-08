import type { Prisma } from '@/generated/prisma/client';
import type { Transaction } from '@/lib/db';

export async function insertAuditLog(
  tx: Transaction,
  data: Prisma.AuditLogUncheckedCreateInput,
): Promise<void> {
  await tx.auditLog.create({ data });
}
