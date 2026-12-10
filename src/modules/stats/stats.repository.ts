import type { OrderStatus } from '@/generated/prisma/client';
import { prisma } from '@/lib/db';

export type RevenueRow = { orders: number; sales: bigint; refunded: bigint };

/**
 * Orders paid since `since`, what they came to and what has been refunded on them so far.
 * Refunds count only when they went through.
 */
export async function sumRevenueSince(since: Date): Promise<RevenueRow> {
  const [row] = await prisma.$queryRaw<RevenueRow[]>`
    SELECT count(*)::int AS orders,
      coalesce(sum(o.total), 0)::bigint AS sales,
      coalesce(sum(r.amount), 0)::bigint AS refunded
    FROM orders o
    LEFT JOIN LATERAL (
      SELECT sum(rf.amount) AS amount
      FROM refunds rf JOIN payments p ON p.id = rf.payment_id
      WHERE p.order_id = o.id AND rf.status = 'succeeded'
    ) r ON true
    WHERE o.paid_at >= ${since}`;
  return row ?? { orders: 0, sales: 0n, refunded: 0n };
}

export async function countOrdersByStatus(): Promise<{ status: OrderStatus; count: number }[]> {
  const rows = await prisma.order.groupBy({ by: ['status'], _count: { _all: true } });
  return rows.map((row) => ({ status: row.status, count: row._count._all }));
}

export type LowStockRow = {
  productId: string;
  nameId: string;
  nameEn: string;
  /** `stock`: units in one stock pool; `license_keys`: unsold keys of the product. */
  kind: 'stock' | 'license_keys';
  units: number;
  /** The active variants that sell from it. */
  skus: string[];
};

/**
 * Stock pools and license-key products of unarchived products with `threshold` units or fewer,
 * fewest first and the newest product first among equals, with how many there are in all.
 */
export async function findLowStock(
  threshold: number,
  limit: number,
): Promise<{ rows: LowStockRow[]; total: number }> {
  const rows = await prisma.$queryRaw<(LowStockRow & { total: number })[]>`
    WITH low AS (
      SELECT p.id AS "productId", p.name_id AS "nameId", p.name_en AS "nameEn",
        'stock' AS kind, sp.stock AS units, p.created_at,
        ARRAY(SELECT v.sku FROM product_variants v
              WHERE v.stock_pool_id = sp.id AND v.is_active ORDER BY v.sort, v.sku) AS skus
      FROM stock_pools sp JOIN products p ON p.id = sp.product_id
      WHERE p.type = 'physical' AND p.status <> 'archived' AND sp.stock <= ${threshold}
        AND EXISTS (SELECT 1 FROM product_variants v WHERE v.stock_pool_id = sp.id AND v.is_active)
      UNION ALL
      SELECT p.id, p.name_id, p.name_en, 'license_keys', k.units, p.created_at,
        ARRAY(SELECT v.sku FROM product_variants v
              WHERE v.product_id = p.id AND v.is_active ORDER BY v.sort, v.sku)
      FROM products p
      CROSS JOIN LATERAL (
        SELECT count(*)::int AS units FROM license_keys lk
        WHERE lk.product_id = p.id AND lk.order_item_id IS NULL
      ) k
      WHERE p.type = 'digital' AND p.digital_delivery = 'license_key'
        AND p.status <> 'archived' AND k.units <= ${threshold}
    )
    SELECT "productId", "nameId", "nameEn", kind, units, skus, count(*) OVER ()::int AS total
    FROM low
    ORDER BY units, created_at DESC, "productId"
    LIMIT ${limit}`;
  return {
    rows: rows.map(({ total: _total, ...row }) => row),
    total: rows[0]?.total ?? 0,
  };
}
