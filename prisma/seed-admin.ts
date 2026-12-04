import { readSeedEnv } from '@/config/seed-env';
import { prisma } from '@/lib/db';
import { logger } from '@/lib/logger';

import { ensureAccount } from './seed/accounts';

/** npm run seed:admin: creates the store owner's admin account from ADMIN_EMAIL/ADMIN_PASSWORD. */
const seedEnv = readSeedEnv();
if (!seedEnv.ADMIN_EMAIL || !seedEnv.ADMIN_PASSWORD) {
  throw new Error('Set ADMIN_EMAIL and ADMIN_PASSWORD (8+ characters) to create the admin.');
}

try {
  const { created } = await ensureAccount(
    prisma,
    { url: seedEnv.SUPABASE_URL, secretKey: seedEnv.SUPABASE_SECRET_KEY },
    {
      email: seedEnv.ADMIN_EMAIL,
      password: seedEnv.ADMIN_PASSWORD,
      role: 'admin',
      name: 'Admin',
      locale: 'id',
    },
  );
  logger.info(
    created ? 'admin account created' : 'admin account already existed; role set to admin',
  );
} finally {
  await prisma.$disconnect();
}
