import type { SeedProduct } from './demo-data';

/** Tea, brewing gear and e-books. */
export const otherProducts: SeedProduct[] = [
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
    status: 'active',
    category: 'teh',
    slug: { id: 'teh-hitam-kayu-aro', en: 'kayu-aro-black-tea' },
    name: { id: 'Teh Hitam Kayu Aro', en: 'Kayu Aro Black Tea' },
    description: {
      id: 'Teh hitam dari kebun teh Kayu Aro di kaki Gunung Kerinci, Jambi. Cocok diminum dengan susu.',
      en: 'Black tea from the Kayu Aro estate at the foot of Mount Kerinci, Jambi. Lovely with milk.',
    },
    options: [],
    variants: [{ sku: 'KAYU-ARO-100G', optionValues: {}, price: 45_000n, stock: 22, weightG: 100 }],
  },
  {
    type: 'physical',
    status: 'active',
    category: 'alat-seduh',
    slug: { id: 'dripper-v60-keramik', en: 'ceramic-v60-dripper' },
    name: { id: 'Dripper V60 Keramik', en: 'Ceramic V60 Dripper' },
    description: {
      id: 'Dripper keramik ukuran 02 untuk 1–4 cangkir. Menjaga suhu seduhan tetap stabil.',
      en: 'Size 02 ceramic dripper for 1–4 cups. Keeps the brewing temperature steady.',
    },
    options: [
      {
        key: 'color',
        name: { id: 'Warna', en: 'Colour' },
        values: [
          { key: 'white', label: { id: 'Putih', en: 'White' } },
          { key: 'black', label: { id: 'Hitam', en: 'Black' } },
        ],
      },
    ],
    variants: [
      {
        sku: 'V60-WHITE',
        optionValues: { color: 'white' },
        price: 175_000n,
        stock: 7,
        weightG: 450,
      },
      {
        sku: 'V60-BLACK',
        optionValues: { color: 'black' },
        price: 175_000n,
        stock: 3,
        weightG: 450,
      },
    ],
  },
  {
    type: 'physical',
    status: 'active',
    category: 'alat-seduh',
    slug: { id: 'kertas-filter-v60', en: 'v60-paper-filters' },
    name: { id: 'Kertas Filter V60 (100 lembar)', en: 'V60 Paper Filters (100 sheets)' },
    description: {
      id: 'Kertas filter ukuran 02 tanpa pemutih, isi 100 lembar.',
      en: 'Unbleached size 02 paper filters, 100 sheets.',
    },
    options: [],
    variants: [
      { sku: 'FILTER-V60-100', optionValues: {}, price: 45_000n, stock: 50, weightG: 150 },
    ],
  },
  {
    type: 'digital',
    digitalDelivery: 'file',
    status: 'active',
    category: 'e-book',
    slug: { id: 'resep-kopi-susu', en: 'iced-coffee-recipes' },
    name: { id: 'E-book Resep Kopi Susu Kekinian', en: 'Indonesian Iced Coffee Recipes E-book' },
    description: {
      id: '25 resep kopi susu ala kedai, dari es kopi susu gula aren sampai kopi pandan.',
      en: '25 café-style iced coffee recipes, from palm-sugar iced latte to pandan coffee.',
    },
    options: [],
    variants: [{ sku: 'EBOOK-KOPI-SUSU', optionValues: {}, price: 39_000n, stock: 0 }],
    asset: {
      storageKey: 'seed/resep-kopi-susu.pdf',
      filename: 'resep-kopi-susu.pdf',
      sizeBytes: 3_100_000n,
    },
  },
];
