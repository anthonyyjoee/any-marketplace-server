/**
 * Every error code the API can return. The client translates these, so a code is part of the
 * API contract: add new ones freely, never rename or remove one.
 */
export const ERROR_CODES = [
  'VALIDATION_ERROR',
  'UNAUTHENTICATED',
  'FORBIDDEN',
  'NOT_FOUND',
  'PAYLOAD_TOO_LARGE',
  'UNSUPPORTED_MEDIA_TYPE',
  'SLUG_TAKEN',
  'CATEGORY_IN_USE',
  'SKU_TAKEN',
  'STOCK_CHANGED',
  'OUT_OF_STOCK',
  'INVALID_STATUS_TRANSITION',
  'REFUND_NOT_SUPPORTED',
  'PARTIAL_REFUND_NOT_SUPPORTED',
  'REFUND_TOO_LARGE',
  'CART_FULL',
  'CART_EMPTY',
  'CART_NOT_READY',
  'CART_CHANGED',
  'SHIPPING_RATE_CHANGED',
  'IDEMPOTENCY_KEY_REUSED',
  'CHECKOUT_IN_PROGRESS',
  'DOWNLOAD_LIMIT_REACHED',
  'ADDRESS_BOOK_FULL',
  'RATE_LIMITED',
  'SHIPPING_PROVIDER_ERROR',
  'PAYMENT_PROVIDER_ERROR',
  'INTERNAL_ERROR',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];
