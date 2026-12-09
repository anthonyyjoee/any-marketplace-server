/** The guest cart's cookie: a random token, of which the database keeps only a hash (CART-1). */
export const CART_COOKIE = 'cart_token';
/** A guest cart is kept 30 days after it last changed. */
export const CART_COOKIE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
/** The cookie goes with every API call that uses the cart, checkout included. */
export const CART_COOKIE_PATH = '/api/v1';

/** The most of one variant a cart line holds, even for a file that never runs out. */
export const MAX_LINE_QUANTITY = 99;
/** The most lines one cart holds. */
export const MAX_CART_LINES = 50;

/** Why a line can't be bought as it is; checkout refuses a cart with any. */
export const LINE_ISSUES = ['unavailable', 'soldOut', 'exceedsStock'] as const;
export type LineIssue = (typeof LINE_ISSUES)[number];
