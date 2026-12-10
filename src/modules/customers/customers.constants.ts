/** Orders of a customer shown on their page; the order list filtered by customer has them all. */
export const RECENT_ORDERS_LIMIT = 10;

/** The admin's customer search: a name, an email or a phone number. */
export const CUSTOMER_SEARCH_MAX_LENGTH = 100;

export const CUSTOMER_SORTS = [
  'createdAt:desc',
  'createdAt:asc',
  'totalSpent:desc',
  'lastOrderAt:desc',
] as const;
export type CustomerSort = (typeof CUSTOMER_SORTS)[number];
