import type { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/lib/db';
import type { Transaction } from '@/lib/db';

import { DOWNLOADABLE_ORDER_STATUSES } from './downloads.constants';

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
 *
 * The keys are picked in a MATERIALIZED CTE so the pick runs exactly once. Written as
 * `WHERE id IN (SELECT … LIMIT n FOR UPDATE SKIP LOCKED)`, a plan that rescans the subquery per
 * row skips the keys this statement already took and picks new ones, so LIMIT stops capping it.
 */
export async function assignKeys(
  tx: Transaction,
  item: { id: string; productId: string },
  count: number,
  at: Date,
): Promise<number> {
  return tx.$executeRaw`
    WITH picked AS MATERIALIZED (
      SELECT id FROM license_keys
      WHERE product_id = ${item.productId}::uuid AND order_item_id IS NULL
      ORDER BY created_at, id
      LIMIT ${count}
      FOR UPDATE SKIP LOCKED
    )
    UPDATE license_keys SET order_item_id = ${item.id}::uuid, assigned_at = ${at}
    FROM picked WHERE license_keys.id = picked.id`;
}

export async function countUnusedKeys(tx: Transaction, productId: string): Promise<number> {
  return tx.licenseKey.count({ where: { productId, orderItemId: null } });
}

/** What delivering a digital item needs: its download record, the product's files and keys. */
export const digitalItem = {
  id: true,
  quantity: true,
  download: { select: { id: true, count: true, max: true } },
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

const libraryItem = {
  ...digitalItem,
  nameSnapshot: true,
  optionsSnapshot: true,
  order: { select: { number: true, paidAt: true } },
} as const satisfies Prisma.OrderItemSelect;

export type LibraryRow = Prisma.OrderItemGetPayload<{ select: typeof libraryItem }>;

/** A page of the digital items the user has paid for and keeps, the latest bought first. */
export async function findLibraryItems(
  userId: string,
  page: { skip: number; take: number },
): Promise<{ rows: LibraryRow[]; total: number }> {
  const where = {
    type: 'digital',
    order: { userId, status: { in: [...DOWNLOADABLE_ORDER_STATUSES] } },
  } as const satisfies Prisma.OrderItemWhereInput;
  // Not one transaction: its connection can't run the nested queries alongside each other.
  const [rows, total] = await Promise.all([
    prisma.orderItem.findMany({
      where,
      select: libraryItem,
      // The id breaks ties, so pages never repeat or skip an item.
      orderBy: [{ order: { paidAt: 'desc' } }, { createdAt: 'asc' }, { id: 'asc' }],
      ...page,
    }),
    prisma.orderItem.count({ where }),
  ]);
  return { rows, total };
}

export type DownloadAllowanceRow = {
  orderItemId: string;
  count: number;
  max: number;
  lastAt: Date | null;
};

/** The download records of the order's file items. */
export async function findAllowancesOfOrder(orderId: string): Promise<DownloadAllowanceRow[]> {
  return prisma.download.findMany({
    where: { orderItem: { orderId } },
    select: { orderItemId: true, count: true, max: true, lastAt: true },
  });
}

/** Locks the item's download record, if the item is the order's and has one. */
export async function lockAllowance(
  tx: Transaction,
  orderId: string,
  orderItemId: string,
): Promise<{ id: string; count: number } | null> {
  const rows = await tx.$queryRaw<{ id: string; count: number }[]>`
    SELECT d.id, d.count FROM downloads d JOIN order_items i ON i.id = d.order_item_id
    WHERE d.order_item_id = ${orderItemId}::uuid AND i.order_id = ${orderId}::uuid
    FOR UPDATE OF d`;
  return rows[0] ?? null;
}

export async function resetAllowance(tx: Transaction, id: string): Promise<void> {
  await tx.download.update({ where: { id }, data: { count: 0 } });
}

export type KeyStockRow = { productId: string; nameId: string; nameEn: string; left: number };

/** The license-key products of the order, with how many unused keys each has now. */
export async function findKeyStockOfOrder(orderId: string): Promise<KeyStockRow[]> {
  const products = await prisma.product.findMany({
    where: { digitalDelivery: 'license_key', orderItems: { some: { orderId } } },
    select: {
      id: true,
      nameId: true,
      nameEn: true,
      _count: { select: { licenseKeys: { where: { orderItemId: null } } } },
    },
    orderBy: { nameEn: 'asc' },
  });
  return products.map(({ id, nameId, nameEn, _count }) => ({
    productId: id,
    nameId,
    nameEn,
    left: _count.licenseKeys,
  }));
}
