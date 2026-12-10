import { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/lib/db';
import type { Locale } from '@/lib/localized';

import type { CustomerSort } from './customers.constants';

export type CustomerRow = {
  id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  locale: Locale;
  createdAt: Date;
  orderCount: number;
  lastOrderAt: Date | null;
  /** Totals of their paid orders. */
  paid: bigint;
  /** What has been refunded on their orders. */
  refunded: bigint;
};

const ORDER_BY: Record<CustomerSort, Prisma.Sql> = {
  'createdAt:desc': Prisma.sql`p.created_at DESC`,
  'createdAt:asc': Prisma.sql`p.created_at ASC`,
  'totalSpent:desc': Prisma.sql`(o.paid - r.refunded) DESC`,
  'lastOrderAt:desc': Prisma.sql`o.last_order_at DESC NULLS LAST`,
};

/** Customer accounts with their sign-in email and what they have ordered. */
const customers = (where: Prisma.Sql) => Prisma.sql`
  FROM profiles p
  JOIN auth.users u ON u.id = p.id
  CROSS JOIN LATERAL (
    SELECT count(*)::int AS order_count, max(created_at) AS last_order_at,
      coalesce(sum(total) FILTER (WHERE paid_at IS NOT NULL), 0)::bigint AS paid
    FROM orders WHERE user_id = p.id
  ) o
  CROSS JOIN LATERAL (
    SELECT coalesce(sum(rf.amount), 0)::bigint AS refunded
    FROM refunds rf
    JOIN payments pm ON pm.id = rf.payment_id
    JOIN orders ord ON ord.id = pm.order_id
    WHERE ord.user_id = p.id AND rf.status = 'succeeded'
  ) r
  WHERE p.role = 'customer' AND ${where}`;

const columns = Prisma.sql`
  SELECT p.id, p.name, u.email, p.phone, p.locale::text AS locale, p.created_at AS "createdAt",
    o.order_count AS "orderCount", o.last_order_at AS "lastOrderAt", o.paid, r.refunded`;

/** `%` and `_` in a search are the characters themselves, not wildcards. */
const likePattern = (q: string) => `%${q.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;

function searchFor(q: string | undefined): Prisma.Sql {
  if (!q) return Prisma.sql`true`;
  const pattern = likePattern(q);
  return Prisma.sql`(p.name ILIKE ${pattern} OR u.email ILIKE ${pattern} OR p.phone ILIKE ${pattern})`;
}

/** A page of customers matching the search, with how many match in all. */
export async function findCustomers(
  q: string | undefined,
  sort: CustomerSort,
  page: { skip: number; take: number },
): Promise<{ rows: CustomerRow[]; total: number }> {
  const where = searchFor(q);
  const [rows, [count]] = await Promise.all([
    prisma.$queryRaw<CustomerRow[]>`
      ${columns} ${customers(where)}
      ORDER BY ${ORDER_BY[sort]}, p.id
      LIMIT ${page.take} OFFSET ${page.skip}`,
    prisma.$queryRaw<{ total: number }[]>`
      SELECT count(*)::int AS total FROM profiles p JOIN auth.users u ON u.id = p.id
      WHERE p.role = 'customer' AND ${where}`,
  ]);
  return { rows, total: count?.total ?? 0 };
}

export async function findCustomerById(id: string): Promise<CustomerRow | null> {
  const [row] = await prisma.$queryRaw<CustomerRow[]>`
    ${columns} ${customers(Prisma.sql`p.id = ${id}::uuid`)}`;
  return row ?? null;
}
