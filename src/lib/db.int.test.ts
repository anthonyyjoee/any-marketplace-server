import { afterAll, describe, expect, it } from 'vitest';

import { prisma } from './db';

afterAll(async () => {
  await prisma.$disconnect();
});

describe('prisma', () => {
  it('connects to the local database as the table owner', async () => {
    const [row] = await prisma.$queryRaw<{ user: string }[]>`SELECT current_user AS "user"`;

    expect(row?.user).toBe('postgres');
  });
});
