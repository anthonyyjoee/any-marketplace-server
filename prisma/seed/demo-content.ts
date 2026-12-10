import type { PrismaClient } from '@/generated/prisma/client';
import type { LandingContent } from '@/modules/content/content.schemas';

/** Featured on the demo landing page, in this order, by Indonesian slug. */
export const demoFeaturedSlugs = [
  'kopi-arabika-gayo',
  'teh-hijau-melati',
  'dripper-v60-keramik',
  'panduan-seduh-manual',
];

type DemoLanding = Omit<LandingContent, 'featuredProductIds'>;

/** The demo store's landing page; its testimonials say they're from demo customers. */
export const demoLanding: Record<'id' | 'en', DemoLanding> = {
  id: {
    hero: {
      title: 'Kopi dan teh Nusantara, segar dari kebun',
      subtitle: 'Biji kopi dipanggang setiap minggu dan dikirim ke seluruh Indonesia.',
      cta: { label: 'Lihat produk', href: '/products' },
      image: null,
    },
    values: [
      {
        title: 'Dipanggang setiap minggu',
        text: 'Kami memanggang dalam jumlah kecil, jadi kopi Anda selalu segar.',
      },
      {
        title: 'Langsung dari kebun',
        text: 'Biji kopi dan daun teh kami beli langsung dari kebun di Gayo, Toraja dan Kintamani.',
      },
      {
        title: 'Dikirim ke seluruh Indonesia',
        text: 'Pilih kurir yang Anda suka; ongkos kirim dihitung otomatis.',
      },
    ],
    testimonials: [
      {
        quote: 'Arabika Gayo-nya wangi sekali, pas untuk V60 setiap pagi.',
        author: 'Rina',
        role: 'Pelanggan demo',
      },
      {
        quote: 'Pengiriman cepat dan kemasannya rapi.',
        author: 'Budi',
        role: 'Pelanggan demo',
      },
    ],
    faq: [
      {
        question: 'Berapa lama pengiriman?',
        answer: 'Pesanan dikirim dalam 1–2 hari kerja; lama perjalanan tergantung kurir dan kota.',
      },
      {
        question: 'Bisakah saya memilih gilingan kopi?',
        answer: 'Bisa. Pilih biji utuh atau bubuk di halaman produk.',
      },
      {
        question: 'Bagaimana cara mengunduh e-book?',
        answer: 'Setelah pembayaran berhasil, tautan unduhan dikirim ke email Anda.',
      },
    ],
  },
  en: {
    hero: {
      title: 'Indonesian coffee and tea, fresh from the farm',
      subtitle: 'Beans roasted every week and shipped anywhere in Indonesia.',
      cta: { label: 'See the products', href: '/products' },
      image: null,
    },
    values: [
      {
        title: 'Roasted every week',
        text: 'We roast in small batches, so your coffee is always fresh.',
      },
      {
        title: 'Straight from the farm',
        text: 'We buy beans and tea leaves directly from farms in Gayo, Toraja and Kintamani.',
      },
      {
        title: 'Shipped across Indonesia',
        text: 'Pick the courier you like; shipping is calculated for you.',
      },
    ],
    testimonials: [
      {
        quote: 'The Gayo Arabica smells wonderful, just right for my morning V60.',
        author: 'Rina',
        role: 'Demo customer',
      },
      {
        quote: 'Fast delivery and neat packaging.',
        author: 'Budi',
        role: 'Demo customer',
      },
    ],
    faq: [
      {
        question: 'How long does shipping take?',
        answer: 'Orders ship within 1–2 working days; travel time depends on the courier and city.',
      },
      {
        question: 'Can I choose how the coffee is ground?',
        answer: 'Yes. Pick whole beans or ground on the product page.',
      },
      {
        question: 'How do I download an e-book?',
        answer: 'Once payment succeeds, the download link is emailed to you.',
      },
    ],
  },
};

/**
 * Creates the demo landing page when there is none, after the catalog, whose ids it features.
 * Content that already exists is left alone, so the seed never undoes the admin's edits, unless
 * `replace` is set: the nightly demo reset puts the demo page back.
 */
export async function seedDemoContent(
  prisma: PrismaClient,
  { replace = false }: { replace?: boolean } = {},
): Promise<void> {
  const products = await prisma.product.findMany({
    where: { slugId: { in: demoFeaturedSlugs } },
    select: { id: true, slugId: true },
  });
  const featuredProductIds = demoFeaturedSlugs.flatMap((slug) =>
    products.filter((product) => product.slugId === slug).map((product) => product.id),
  );
  for (const locale of ['id', 'en'] as const) {
    await prisma.pageContent.upsert({
      where: { key_locale: { key: 'landing', locale } },
      create: { key: 'landing', locale, value: { ...demoLanding[locale], featuredProductIds } },
      update: replace ? { value: { ...demoLanding[locale], featuredProductIds } } : {},
    });
  }
}
