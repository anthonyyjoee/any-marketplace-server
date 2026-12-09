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

export type KeyItem = { id: string; productId: string; quantity: number; assigned: number };

/** The order's items delivered as license keys, with how many keys each has already. */
export async function findKeyItems(tx: Transaction, orderId: string): Promise<KeyItem[]> {
  const rows = await tx.orderItem.findMany({
    where: { orderId, type: 'digital', product: { digitalDelivery: 'license_key' } },
    select: {
      id: true,
      productId: true,
      quantity: true,
      _count: { select: { licenseKeys: true } },
    },
  });
  return rows.flatMap(({ id, productId, quantity, _count }) =>
    productId ? [{ id, productId, quantity, assigned: _count.licenseKeys }] : [],
  );
}

/**
 * Gives the item up to `count` of the product's unused keys, oldest first, and returns how many
 * it got. Keys another transaction is assigning are skipped, so two orders never share one.
 */
export async function assignKeys(
  tx: Transaction,
  item: { id: string; productId: string },
  count: number,
  at: Date,
): Promise<number> {
  return tx.$executeRaw`
    UPDATE license_keys SET order_item_id = ${item.id}::uuid, assigned_at = ${at}
    WHERE id IN (
      SELECT id FROM license_keys
      WHERE product_id = ${item.productId}::uuid AND order_item_id IS NULL
      ORDER BY created_at, id
      LIMIT ${count}
      FOR UPDATE SKIP LOCKED
    )`;
}

export async function countUnusedKeys(tx: Transaction, productId: string): Promise<number> {
  return tx.licenseKey.count({ where: { productId, orderItemId: null } });
}

const digitalItem = {
  id: true,
  quantity: true,
  download: { select: { id: true } },
  product: {
    select: {
      digitalDelivery: true,
      digitalAssets: { orderBy: { createdAt: 'asc' }, select: { id: true, filename: true } },
    },
  },
  licenseKeys: { orderBy: { assignedAt: 'asc' }, select: { keyEncrypted: true } },
} satisfies Prisma.OrderItemSelect;

export type DigitalItem = Prisma.OrderItemGetPayload<{ select: typeof digitalItem }>;

/** The order's digital items with their download record, the product's files and their keys. */
export async function findDigitalItems(orderId: string): Promise<DigitalItem[]> {
  return prisma.orderItem.findMany({
    where: { orderId, type: 'digital' },
    orderBy: { createdAt: 'asc' },
    select: digitalItem,
  });
}
