import type { Locale, Localized } from '@/lib/localized';
import { toPageMeta, toSkipTake } from '@/lib/pagination';
import type { PageMeta, Pagination } from '@/lib/pagination';

import { toDelivery } from './downloads.delivery';
import type { LibraryItem } from './downloads.library.schemas';
import { findLibraryItems } from './downloads.repository';
import type { LibraryRow } from './downloads.repository';

type Options = { name: Localized; value: Localized }[];

export function toLibraryItem(row: LibraryRow, locale: Locale): LibraryItem {
  const { files, keys, missingKeys } = toDelivery(row);
  return {
    orderNumber: row.order.number,
    // Only paid orders are listed, so paidAt is set.
    paidAt: (row.order.paidAt ?? new Date(0)).toISOString(),
    name: (row.nameSnapshot as Localized)[locale],
    options: (row.optionsSnapshot as Options).map((option) => ({
      name: option.name[locale],
      value: option.value[locale],
    })),
    quantity: row.quantity,
    files,
    downloads:
      row.download && files.length > 0 ? { used: row.download.count, max: row.download.max } : null,
    keys,
    missingKeys,
  };
}

/** The customer's digital purchases with their links and keys (DIG-1, DIG-3). */
export async function listLibrary(
  userId: string,
  query: Pagination & { locale: Locale },
): Promise<{ rows: LibraryItem[]; meta: PageMeta }> {
  const { rows, total } = await findLibraryItems(userId, toSkipTake(query));
  return {
    rows: rows.map((row) => toLibraryItem(row, query.locale)),
    meta: toPageMeta(query, total),
  };
}
