import { env } from '@/config/env';
import { readSeedEnv, supabaseAdminConfig } from '@/config/seed-env';
import { prisma } from '@/lib/db';
import { logger } from '@/lib/logger';

import { seedDemo } from './seed/demo';
import { seedDemoAccounts } from './seed/demo-accounts';
import { demoProducts } from './seed/demo-data';
import { seedDemoImages } from './seed/demo-images';

if (env.NODE_ENV === 'production') {
  throw new Error('The demo seed is for development and demo databases only.');
}

const seedEnv = readSeedEnv();

try {
  await seedDemo(prisma);
  logger.info('demo catalog seeded');

  const products = await prisma.product.findMany({
    where: { slugId: { in: demoProducts.map((product) => product.slug.id) } },
    select: {
      id: true,
      slugId: true,
      nameId: true,
      nameEn: true,
      category: { select: { slugId: true } },
    },
  });
  const added = await seedDemoImages(
    prisma,
    products.map(({ category, ...product }) => ({
      ...product,
      categorySlug: category?.slugId ?? null,
    })),
  );
  logger.info(`demo images: ${added} uploaded`);

  if (seedEnv.DEMO_PASSWORD) {
    await seedDemoAccounts(prisma, supabaseAdminConfig(seedEnv), seedEnv.DEMO_PASSWORD);
    logger.info('demo accounts ready: customer@demo.test and admin@demo.test');
  } else {
    logger.info('DEMO_PASSWORD is not set, so no demo accounts were created');
  }
} finally {
  await prisma.$disconnect();
}
