import { env } from '@/config/env';
import { decryptSecret } from '@/lib/encryption';

import { findDigitalItems } from './downloads.repository';
import type { DigitalItem } from './downloads.repository';
import { downloadToken } from './downloads.tokens';

/** What a paid order's digital items deliver, per item. */
export type Delivery = {
  orderItemId: string;
  /** Download links, one per file of the product. */
  files: { filename: string; url: string }[];
  /** The item's license keys, decrypted. Never log them. */
  keys: string[];
  /** Keys still owed because the pool ran out. */
  missingKeys: number;
};

/** The download link of a file bought, on the API. */
export function downloadUrl(downloadId: string, fileId: string): string {
  return `${env.API_URL}/api/v1/downloads/${downloadToken({ downloadId, fileId })}`;
}

/** The download links and license keys a digital item delivers. */
export function toDelivery(item: DigitalItem): Delivery {
  const download = item.download;
  const isKey = item.product?.digitalDelivery === 'license_key';
  return {
    orderItemId: item.id,
    files: download
      ? (item.product?.digitalAssets ?? []).map((file) => ({
          filename: file.filename,
          url: downloadUrl(download.id, file.id),
        }))
      : [],
    keys: item.licenseKeys.map((key) => decryptSecret(key.keyEncrypted)),
    missingKeys: isKey ? Math.max(0, item.quantity - item.licenseKeys.length) : 0,
  };
}

/** The download links and license keys of an order's digital items (DIG-1, DIG-3). */
export async function getDeliveries(orderId: string): Promise<Delivery[]> {
  return (await findDigitalItems(orderId)).map(toDelivery);
}
