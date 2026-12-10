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

/** How the admin's order list can be sorted (ADM-4). */
export const ADMIN_ORDER_SORTS = [
  'createdAt:desc',
  'createdAt:asc',
  'total:desc',
  'total:asc',
] as const;
export type AdminOrderSort = (typeof ADMIN_ORDER_SORTS)[number];

/** The admin's order search: a number, a name or an email. */
export const ORDER_SEARCH_MAX_LENGTH = 100;

/** What an order holds: something to ship, only digital items, or both. */
export const ORDER_CONTENTS = ['physical', 'digital', 'mixed'] as const;
export type OrderContents = (typeof ORDER_CONTENTS)[number];

/**
 * Statuses the admin sets with `PATCH /admin/orders/:number/status`. The others come from payments
 * (paid), or have their own action: ship (shipped), cancel (cancelled) and refund (refunded).
 */
export const ADMIN_SET_STATUSES = ['processing', 'delivered', 'completed'] as const;
export type AdminSetStatus = (typeof ADMIN_SET_STATUSES)[number];

/** Orders one bulk status change takes at most. */
export const BULK_ORDERS_MAX = 50;

/** Courier tracking numbers (resi): letters, digits and dashes. */
export const TRACKING_NO_MAX_LENGTH = 50;
export const TRACKING_NO_PATTERN = /^[A-Za-z0-9-]+$/;

/** A shipped order is complete this many days after it shipped, unless something happened. */
export const COMPLETE_AFTER_DAYS = 7;

/** Orders one transaction of the completion job finishes; it keeps going until none are left. */
export const COMPLETION_BATCH_SIZE = 100;

/** The admin's internal notes on an order. */
export const ORDER_NOTES_MAX_LENGTH = 2000;

/** Orders still in progress: an account that has one can't be deleted yet. */
export const OPEN_ORDER_STATUSES = [
  'pending_payment',
  'paid',
  'processing',
  'shipped',
  'delivered',
] as const;
