import { env } from '@/config/env';
import { readSeedEnv, supabaseAdminConfig } from '@/config/seed-env';
import { prisma } from '@/lib/db';
import { logger } from '@/lib/logger';

import { seedDemo } from './seed/demo';
import { seedDemoAccounts } from './seed/demo-accounts';
import { seedDemoFiles } from './seed/demo-files';
import { seedDemoProductImages } from './seed/demo-images';

if (env.NODE_ENV === 'production') {
  throw new Error('The demo seed is for development and demo databases only.');
}

const seedEnv = readSeedEnv();

try {
  await seedDemo(prisma);
  logger.info('demo catalog seeded');

  const added = await seedDemoProductImages(prisma);
  logger.info(`demo images: ${added} uploaded`);

  const files = await seedDemoFiles(prisma);
  logger.info(`demo files: ${files} uploaded`);

  if (seedEnv.DEMO_PASSWORD) {
    await seedDemoAccounts(prisma, supabaseAdminConfig(seedEnv), seedEnv.DEMO_PASSWORD);
    logger.info('demo accounts ready: customer@demo.test and admin@demo.test');
  } else {
    logger.info('DEMO_PASSWORD is not set, so no demo accounts were created');
  }
} finally {
  await prisma.$disconnect();
}
