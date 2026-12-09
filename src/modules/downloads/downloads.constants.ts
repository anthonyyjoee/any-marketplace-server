/** How long the storage link a download hands out works (DIG-2). */
export const DOWNLOAD_URL_SECONDS = 15 * 60;

/** Order statuses whose files can be downloaded: paid, and not refunded or cancelled. */
export const DOWNLOADABLE_ORDER_STATUSES = [
  'paid',
  'processing',
  'shipped',
  'delivered',
  'completed',
] as const;
