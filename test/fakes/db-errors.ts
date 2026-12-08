import { Prisma } from '@/generated/prisma/client';

/** The error Prisma's pg adapter throws when a write hits the named unique index. */
export function uniqueViolation(index: string): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError('unique', {
    code: 'P2002',
    clientVersion: 'test',
    meta: { driverAdapterError: { cause: { constraint: { index } } } },
  });
}
