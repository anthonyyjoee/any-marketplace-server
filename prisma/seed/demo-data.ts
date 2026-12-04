/** Demo catalog for development: coffee and tea (physical) and an e-book (digital). */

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
  { slug: { id: 'e-book', en: 'e-books' }, name: { id: 'E-book', en: 'E-books' }, sort: 3 },
];

const sizes: SeedOption = {
  key: 'size',
  name: { id: 'Ukuran', en: 'Size' },
  values: [
    { key: '250g', label: { id: '250 g', en: '250 g' } },
    { key: '500g', label: { id: '500 g', en: '500 g' } },
    { key: '1kg', label: { id: '1 kg', en: '1 kg' } },
  ],
};

const grinds: SeedOption = {
  key: 'grind',
  name: { id: 'Gilingan', en: 'Grind' },
  values: [
    { key: 'whole', label: { id: 'Biji utuh', en: 'Whole beans' } },
    { key: 'ground', label: { id: 'Bubuk', en: 'Ground' } },
  ],
};

const gayoPrices: Record<string, { price: bigint; weightG: number }> = {
  '250g': { price: 85_000n, weightG: 250 },
  '500g': { price: 160_000n, weightG: 500 },
  '1kg': { price: 300_000n, weightG: 1000 },
};

export const demoProducts: SeedProduct[] = [
  {
    type: 'physical',
    status: 'active',
    category: 'kopi',
    slug: { id: 'kopi-arabika-gayo', en: 'gayo-arabica-coffee' },
    name: { id: 'Kopi Arabika Gayo', en: 'Gayo Arabica Coffee' },
    description: {
      id: 'Kopi arabika dari dataran tinggi Gayo, Aceh. Rasa cokelat dan rempah dengan keasaman lembut.',
      en: 'Arabica from the Gayo highlands of Aceh. Chocolate and spice notes with a gentle acidity.',
    },
    options: [sizes, grinds],
    variants: sizes.values.flatMap((size) =>
      grinds.values.map((grind) => ({
        sku: `GAYO-${size.key.toUpperCase()}-${grind.key.toUpperCase()}`,
        optionValues: { size: size.key, grind: grind.key },
        ...(gayoPrices[size.key] ?? { price: 0n, weightG: 0 }),
        // One sold-out combination, to show "Stok habis".
        stock: size.key === '1kg' && grind.key === 'ground' ? 0 : 25,
      })),
    ),
  },
  {
    type: 'physical',
    status: 'active',
    category: 'kopi',
    slug: { id: 'kopi-robusta-lampung', en: 'lampung-robusta-coffee' },
    name: { id: 'Kopi Robusta Lampung', en: 'Lampung Robusta Coffee' },
    description: {
      id: 'Robusta pilihan dari Lampung, pekat dan cocok untuk kopi susu.',
      en: 'Selected robusta from Lampung, bold and great with milk.',
    },
    options: [],
    variants: [
      {
        sku: 'LAMPUNG-250G',
        optionValues: {},
        price: 55_000n,
        compareAtPrice: 65_000n,
        stock: 40,
        weightG: 250,
      },
    ],
  },
  {
    type: 'physical',
    status: 'active',
    category: 'teh',
    slug: { id: 'teh-hijau-melati', en: 'jasmine-green-tea' },
    name: { id: 'Teh Hijau Melati', en: 'Jasmine Green Tea' },
    description: {
      id: 'Teh hijau dengan bunga melati asli dari Jawa Tengah.',
      en: 'Green tea scented with real jasmine flowers from Central Java.',
    },
    options: [
      {
        key: 'size',
        name: { id: 'Ukuran', en: 'Size' },
        values: [
          { key: '100g', label: { id: '100 g', en: '100 g' } },
          { key: '250g', label: { id: '250 g', en: '250 g' } },
        ],
      },
    ],
    variants: [
      {
        sku: 'MELATI-100G',
        optionValues: { size: '100g' },
        price: 35_000n,
        stock: 30,
        weightG: 100,
      },
      {
        sku: 'MELATI-250G',
        optionValues: { size: '250g' },
        price: 80_000n,
        stock: 8,
        weightG: 250,
      },
    ],
  },
  {
    type: 'digital',
    digitalDelivery: 'file',
    status: 'active',
    category: 'e-book',
    slug: { id: 'panduan-seduh-manual', en: 'manual-brewing-guide' },
    name: { id: 'E-book Panduan Seduh Manual', en: 'Manual Brewing Guide E-book' },
    description: {
      id: 'Panduan 60 halaman untuk V60, French press dan Aeropress, lengkap dengan resep.',
      en: 'A 60-page guide to V60, French press and AeroPress, with recipes.',
    },
    options: [],
    variants: [{ sku: 'EBOOK-SEDUH', optionValues: {}, price: 49_000n, stock: 0 }],
    asset: {
      storageKey: 'seed/panduan-seduh-manual.pdf',
      filename: 'panduan-seduh-manual.pdf',
      sizeBytes: 2_400_000n,
    },
  },
  {
    type: 'physical',
    status: 'draft',
    category: 'kopi',
    slug: { id: 'kopi-toraja-kalosi', en: 'toraja-kalosi-coffee' },
    name: { id: 'Kopi Toraja Kalosi', en: 'Toraja Kalosi Coffee' },
    description: { id: 'Segera hadir.', en: 'Coming soon.' },
    options: [],
    variants: [{ sku: 'TORAJA-250G', optionValues: {}, price: 95_000n, stock: 0, weightG: 250 }],
  },
];
