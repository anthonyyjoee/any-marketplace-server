import { PrismaPg } from '@prisma/adapter-pg';

import { env } from '@/config/env';
import { PrismaClient } from '@/generated/prisma/client';
import type { Prisma } from '@/generated/prisma/client';

/** The one Prisma client for the process; connects lazily on the first query. */
export const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: env.DATABASE_URL }),
});

/** The client inside `prisma.$transaction(async (tx) => …)`, for queries that must run in it. */
export type Transaction = Prisma.TransactionClient;
