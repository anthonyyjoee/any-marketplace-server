/** Order numbers, which are also invoice numbers: INV-<Jakarta date>-<sequence of the day>. */
export const ORDER_NUMBER_PREFIX = 'INV';
export const ORDER_SEQUENCE_DIGITS = 4;

/** Orders are numbered by the store's date, not the server's (UTC on Render). */
export const STORE_TIME_ZONE = 'Asia/Jakarta';

/** How long stock is held for an unpaid order; its invoice expires at the same time (CHK-3). */
export const RESERVATION_MINUTES = 30;

/** Most unpaid orders one run of the expiry job looks at; the rest wait for the next run. */
export const EXPIRY_BATCH_SIZE = 50;

/** A payment this old with no callback yet is asked about: callbacks usually come in seconds. */
export const RECONCILE_AFTER_MINUTES = 5;

/** Most pending payments one run of the reconciliation job asks the provider about. */
export const RECONCILE_BATCH_SIZE = 50;

/** Postgres advisory lock taken while numbering an order, so two orders never get one number. */
export const ORDER_NUMBER_LOCK = 724_001;

/** Every order status, in the order an order moves through them. */
export const ORDER_STATUSES = [
  'pending_payment',
  'paid',
  'processing',
  'shipped',
  'delivered',
  'completed',
  'cancelled',
  'refunded',
] as const;
