import type { SeedOption, SeedProduct } from './demo-data';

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

export const coffeeProducts: SeedProduct[] = [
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
    status: 'draft',
    category: 'kopi',
    slug: { id: 'kopi-toraja-kalosi', en: 'toraja-kalosi-coffee' },
    name: { id: 'Kopi Toraja Kalosi', en: 'Toraja Kalosi Coffee' },
    description: { id: 'Segera hadir.', en: 'Coming soon.' },
    options: [],
    variants: [{ sku: 'TORAJA-250G', optionValues: {}, price: 95_000n, stock: 0, weightG: 250 }],
  },
  {
    type: 'physical',
    status: 'active',
    category: 'kopi',
    slug: { id: 'kopi-arabika-kintamani', en: 'kintamani-arabica-coffee' },
    name: { id: 'Kopi Arabika Kintamani', en: 'Kintamani Arabica Coffee' },
    description: {
      id: 'Ditanam di lereng Gunung Batur, Bali, bersama pohon jeruk. Rasa jeruk segar dan manis gula aren.',
      en: 'Grown on the slopes of Mount Batur, Bali, alongside citrus trees. Bright citrus with palm-sugar sweetness.',
    },
    options: [
      {
        key: 'size',
        name: { id: 'Ukuran', en: 'Size' },
        values: [
          { key: '250g', label: { id: '250 g', en: '250 g' } },
          { key: '500g', label: { id: '500 g', en: '500 g' } },
        ],
      },
    ],
    variants: [
      {
        sku: 'KINTAMANI-250G',
        optionValues: { size: '250g' },
        price: 90_000n,
        stock: 18,
        weightG: 250,
      },
      {
        sku: 'KINTAMANI-500G',
        optionValues: { size: '500g' },
        price: 170_000n,
        stock: 6,
        weightG: 500,
      },
    ],
  },
  {
    type: 'physical',
    status: 'active',
    category: 'kopi',
    slug: { id: 'kopi-arabika-toraja-sapan', en: 'toraja-sapan-arabica-coffee' },
    name: { id: 'Kopi Arabika Toraja Sapan', en: 'Toraja Sapan Arabica Coffee' },
    description: {
      id: 'Dari Sapan, Tana Toraja, di ketinggian 1.600 mdpl. Bodi tebal dengan rasa karamel dan kayu manis.',
      en: 'From Sapan, Tana Toraja, at 1,600 m. Full body with caramel and cinnamon notes.',
    },
    options: [],
    variants: [
      { sku: 'TORAJA-SAPAN-250G', optionValues: {}, price: 98_000n, stock: 12, weightG: 250 },
    ],
  },
];
