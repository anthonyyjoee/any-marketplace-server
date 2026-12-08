import type { ProductVariant } from '@/generated/prisma/client';
import type { ProductDetail } from '@/modules/products/products.repository';

const CREATED_AT = new Date('2026-12-04T03:15:00.000Z');

/** An in-memory variant row for unit tests (no database). */
export function buildVariant(overrides: Partial<ProductVariant> = {}): ProductVariant {
  return {
    id: '9d1e8f2a-3b4c-4d5e-8f6a-7b8c9d0e1f2a',
    productId: '5a4b3c2d-1e0f-4a9b-8c7d-6e5f4a3b2c1d',
    sku: 'KOPI-GAYO-250',
    optionValues: {},
    price: 85_000n,
    compareAtPrice: null,
    stock: 10,
    weightG: 250,
    lengthCm: null,
    widthCm: null,
    heightCm: null,
    isActive: true,
    sort: 0,
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
    ...overrides,
  };
}

/** An in-memory product with one variant, for unit tests (no database). */
export function buildProduct(overrides: Partial<ProductDetail> = {}): ProductDetail {
  return {
    id: '5a4b3c2d-1e0f-4a9b-8c7d-6e5f4a3b2c1d',
    type: 'physical',
    status: 'active',
    digitalDelivery: null,
    categoryId: null,
    slugId: 'kopi-gayo',
    slugEn: 'gayo-coffee',
    nameId: 'Kopi Gayo',
    nameEn: 'Gayo Coffee',
    descriptionId: '',
    descriptionEn: '',
    options: [],
    seoTitleId: null,
    seoTitleEn: null,
    seoDescriptionId: null,
    seoDescriptionEn: null,
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
    variants: [buildVariant()],
    ...overrides,
  };
}
