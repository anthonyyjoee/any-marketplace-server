import type { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/lib/db';
import type { Transaction } from '@/lib/db';

/** The order's items delivered as files; their product may have been deleted since. */
export async function findFileItems(tx: Transaction, orderId: string): Promise<{ id: string }[]> {
  return tx.orderItem.findMany({
    where: { orderId, type: 'digital', product: { digitalDelivery: 'file' } },
    select: { id: true },
  });
}

/** One download record per item; an item that has one keeps it. */
export async function insertDownloads(tx: Transaction, orderItemIds: string[]): Promise<void> {
  if (orderItemIds.length === 0) return;
  await tx.download.createMany({
    data: orderItemIds.map((orderItemId) => ({ orderItemId })),
    skipDuplicates: true,
  });
}

const downloadFile = (fileId: string) =>
  ({
    orderItem: {
      select: {
        order: { select: { status: true } },
        product: {
          select: {
            digitalAssets: {
              where: { id: fileId },
              select: { storageKey: true, filename: true },
            },
          },
        },
      },
    },
  }) satisfies Prisma.DownloadSelect;

export type DownloadFile = Prisma.DownloadGetPayload<{ select: ReturnType<typeof downloadFile> }>;

/** A download with its order's status and the named file, if it belongs to the bought product. */
export async function findDownloadFile(
  downloadId: string,
  fileId: string,
): Promise<DownloadFile | null> {
  return prisma.download.findUnique({ where: { id: downloadId }, select: downloadFile(fileId) });
}

/** Counts one download unless the limit is reached; false when it was. */
export async function countDownload(downloadId: string, at: Date): Promise<boolean> {
  const counted = await prisma.$executeRaw`
    UPDATE downloads SET count = count + 1, last_at = ${at}, updated_at = ${at}
    WHERE id = ${downloadId}::uuid AND count < max`;
  return counted === 1;
}
