import type { Transaction } from '@/lib/db';
import { AppError } from '@/lib/errors/app-error';
import { getStorage } from '@/providers/storage/storage';

import { DOWNLOAD_URL_SECONDS, DOWNLOADABLE_ORDER_STATUSES } from './downloads.constants';
import {
  countDownload,
  findDownloadFile,
  findFileItems,
  insertDownloads,
} from './downloads.repository';
import { readDownloadToken } from './downloads.tokens';

const notFound = () => new AppError('NOT_FOUND', 404, 'This download link is not valid');

/**
 * Opens the downloads of a paid order's file items (DIG-1), in the caller's transaction, and
 * returns how many items it has. Safe to run twice: an item keeps its download record and count.
 */
export async function createDownloads(tx: Transaction, orderId: string): Promise<number> {
  const items = await findFileItems(tx, orderId);
  await insertDownloads(
    tx,
    items.map((item) => item.id),
  );
  return items.length;
}

/**
 * The storage link for a download link's file, valid for 15 minutes; each call counts one of
 * the purchase's downloads (DIG-2). NOT_FOUND for a link that isn't valid, a file no longer on
 * the product, or an order not paid (or refunded); DOWNLOAD_LIMIT_REACHED once all are used.
 */
export async function startDownload(token: string, now = new Date()): Promise<string> {
  const target = readDownloadToken(token);
  if (!target) throw notFound();
  const download = await findDownloadFile(target.downloadId, target.fileId);
  const order = download?.orderItem.order;
  const file = download?.orderItem.product?.digitalAssets[0];
  if (!order || !file) throw notFound();
  if (!(DOWNLOADABLE_ORDER_STATUSES as readonly string[]).includes(order.status)) throw notFound();

  // Signed first: a failure here mustn't use up a download.
  const url = await getStorage().signedDownloadUrl(file.storageKey, {
    expiresInSeconds: DOWNLOAD_URL_SECONDS,
    filename: file.filename,
  });
  if (!(await countDownload(target.downloadId, now))) {
    throw new AppError('DOWNLOAD_LIMIT_REACHED', 403, 'This purchase has no downloads left');
  }
  return url;
}
