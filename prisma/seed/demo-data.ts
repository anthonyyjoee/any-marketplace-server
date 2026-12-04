import { coffeeProducts } from './demo-coffee';
import { otherProducts } from './demo-other-products';

/** Demo catalog for development and the live demo: coffee, tea and brewing gear (physical), e-books (digital). */

type Localized = { id: string; en: string };

export type SeedOption = {
  key: string;
  name: Localized;
  values: { key: string; label: Localized }[];
};

export type SeedVariant = {
  sku: string;
  optionValues: Record<string, string>;
  price: bigint;
  compareAtPrice?: bigint;
  stock: number;
  weightG?: number;
};

export type SeedProduct = {
  type: 'physical' | 'digital';
  digitalDelivery?: 'file' | 'license_key';
  status: 'draft' | 'active';
  category: string;
  slug: Localized;
  name: Localized;
  description: Localized;
  options: SeedOption[];
  variants: SeedVariant[];
  asset?: { storageKey: string; filename: string; sizeBytes: bigint };
};

export type SeedCategory = { slug: Localized; name: Localized; sort: number };

export const demoCategories: SeedCategory[] = [
  { slug: { id: 'kopi', en: 'coffee' }, name: { id: 'Kopi', en: 'Coffee' }, sort: 1 },
  { slug: { id: 'teh', en: 'tea' }, name: { id: 'Teh', en: 'Tea' }, sort: 2 },
  {
    slug: { id: 'alat-seduh', en: 'brewing-gear' },
    name: { id: 'Alat Seduh', en: 'Brewing Gear' },
    sort: 3,
  },
  { slug: { id: 'e-book', en: 'e-books' }, name: { id: 'E-book', en: 'E-books' }, sort: 4 },
];

export const demoProducts: SeedProduct[] = [...coffeeProducts, ...otherProducts];
