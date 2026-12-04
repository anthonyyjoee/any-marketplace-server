import { env } from '@/config/env';
import { prisma } from '@/lib/db';
import { logger } from '@/lib/logger';

import { seedDemo } from './seed/demo';

if (env.NODE_ENV === 'production') {
  throw new Error('The demo seed is for development databases only.');
}

try {
  await seedDemo(prisma);
  logger.info('demo data seeded');
} finally {
  await prisma.$disconnect();
}
