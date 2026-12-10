export const PRODUCT_TYPES = ['physical', 'digital'] as const;
export const DIGITAL_DELIVERIES = ['file', 'license_key'] as const;

export const PRODUCT_NAME_MAX_LENGTH = 120;
export const PRODUCT_DESCRIPTION_MAX_LENGTH = 10_000;
/** Search engines show about this much of a title and description. */
export const SEO_TITLE_MAX_LENGTH = 70;
export const SEO_DESCRIPTION_MAX_LENGTH = 160;

/** Upper bound on any price, a guard against typos (Rp 1 billion). */
export const MAX_PRICE = 1_000_000_000;
export const MAX_STOCK = 1_000_000;
/** 100 kg, the most a courier rate is asked for. */
export const MAX_WEIGHT_G = 100_000;
export const MAX_DIMENSION_CM = 300;

export const SKU_MAX_LENGTH = 64;
export const SEARCH_MAX_LENGTH = 100;

export const ADMIN_PRODUCT_SORTS = [
  'updatedAt:desc',
  'createdAt:desc',
  'createdAt:asc',
  'name:asc',
] as const;
export type AdminProductSort = (typeof ADMIN_PRODUCT_SORTS)[number];

export const PUBLIC_PRODUCT_SORTS = ['createdAt:desc', 'price:asc', 'price:desc'] as const;
export type PublicProductSort = (typeof PUBLIC_PRODUCT_SORTS)[number];
/** Products a store page asks for by id at once, e.g. the featured ones on the landing page. */
export const MAX_PRODUCT_IDS = 50;

/** Statuses the admin sets directly; `archived` has its own endpoint. */
export const EDITABLE_STATUSES = ['draft', 'active'] as const;

export const MAX_OPTIONS = 3;
export const MAX_OPTION_VALUES = 20;
/** Every option combination is a variant; more than this is unmanageable in the admin. */
export const MAX_VARIANTS = 100;
export const OPTION_NAME_MAX_LENGTH = 40;

/** Images per product; the first one is the main image in lists and search results. */
export const MAX_IMAGES = 10;
/** Screen readers read alt text aloud; longer descriptions belong in the product text. */
export const ALT_TEXT_MAX_LENGTH = 150;

/** Files per digital product, e.g. an e-book as PDF and EPUB. */
export const MAX_DIGITAL_FILES = 5;
export const FILENAME_MAX_LENGTH = 255;
export const LICENSE_KEY_MAX_LENGTH = 200;
export const MAX_KEYS_PER_IMPORT = 1000;
/** The admin is warned when fewer unused license keys than this are left (DIG-3). */
export const LOW_KEY_THRESHOLD = 10;

/** Products one bulk action takes at most. */
export const BULK_PRODUCTS_MAX = 50;
