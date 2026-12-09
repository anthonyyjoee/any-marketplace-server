import type { ProductImage, ProductVariant } from '@/generated/prisma/client';
import type { ProductDetail } from '@/modules/products/products.repository';

const CREATED_AT = new Date('2026-12-04T03:15:00.000Z');

type DetailVariant = ProductDetail['variants'][number];

/**
 * An in-memory variant row for unit tests (no database), with its pool's stock. Each variant has its
 * own pool (named after the variant) unless `stockPoolId` says otherwise.
 */
export function buildVariant({
  stock = 10,
  ...overrides
}: Partial<ProductVariant> & { stock?: number } = {}): DetailVariant {
  const id = overrides.id ?? '9d1e8f2a-3b4c-4d5e-8f6a-7b8c9d0e1f2a';
  return {
    id,
    productId: '5a4b3c2d-1e0f-4a9b-8c7d-6e5f4a3b2c1d',
    sku: 'KOPI-GAYO-250',
    optionValues: {},
    price: 85_000n,
    compareAtPrice: null,
    stockPoolId: id,
    weightG: 250,
    lengthCm: null,
    widthCm: null,
    heightCm: null,
    isActive: true,
    sort: 0,
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
    ...overrides,
    stockPool: { stock },
  };
}

/** An in-memory product image for unit tests (no database). */
export function buildImage(overrides: Partial<ProductImage> = {}): ProductImage {
  return {
    id: '3c2b1a09-8f7e-4d6c-9b5a-4e3d2c1b0a9f',
    productId: '5a4b3c2d-1e0f-4a9b-8c7d-6e5f4a3b2c1d',
    url: 'https://images.example.test/uploads/7c9e6679-7425-40de-944b-e07fc1f90ae7',
    altId: 'Biji kopi Gayo',
    altEn: 'Gayo coffee beans',
    optionKey: null,
    optionValue: null,
    sort: 0,
    createdAt: CREATED_AT,
    ...overrides,
  };
}

/** An in-memory product with one variant and no images or files, for unit tests (no database). */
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
    images: [],
    variants: [buildVariant()],
    digitalAssets: [],
    _count: { licenseKeys: 0 },
    ...overrides,
  };
}
