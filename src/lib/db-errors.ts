import { Prisma } from '@/generated/prisma/client';

/** A unique constraint rejected the write (Prisma P2002), e.g. a slug saved twice at once. */
export function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

type DriverAdapterMeta = {
  driverAdapterError?: { cause?: { constraint?: { index?: string } } };
};

/** The unique index a P2002 error names (e.g. `products_slug_id_key`), when Postgres reports it. */
export function uniqueViolationIndex(error: unknown): string | undefined {
  if (!isUniqueViolation(error)) return undefined;
  const meta = (error as Prisma.PrismaClientKnownRequestError).meta as
    DriverAdapterMeta | undefined;
  return meta?.driverAdapterError?.cause?.constraint?.index;
}
