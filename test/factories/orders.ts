import { randomUUID } from 'node:crypto';

import type { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/lib/db';

/** Every factory order uses an address on this domain, so tests can clean up only their own. */
export const TEST_EMAIL_DOMAIN = '@orders.test';

type OrderWithItems = Prisma.OrderGetPayload<{ include: { items: true } }>;

type OrderLine = { variantId: string; productId: string; price: bigint; quantity?: number };

/** A pending order for the given lines, with totals that add up and Rp 20.000 shipping. */
export async function createOrder(
  lines: OrderLine[],
  overrides: Partial<Prisma.OrderUncheckedCreateInput> = {},
): Promise<OrderWithItems> {
  const subtotal = lines.reduce((sum, line) => sum + line.price * BigInt(line.quantity ?? 1), 0n);
  const shippingCost = 20_000n;
  return prisma.order.create({
    data: {
      number: `TEST-${randomUUID()}`,
      email: `buyer-${randomUUID().slice(0, 8)}${TEST_EMAIL_DOMAIN}`,
      name: 'Budi Santoso',
      phone: '+6281234567890',
      locale: 'id',
      subtotal,
      shippingCost,
      total: subtotal + shippingCost,
      ...overrides,
      items: {
        create: lines.map((line) => ({
          productId: line.productId,
          variantId: line.variantId,
          type: 'physical' as const,
          nameSnapshot: { id: 'Kopi Gayo', en: 'Gayo Coffee' },
          skuSnapshot: 'KOPI-TEST',
          priceSnapshot: line.price,
          weightGSnapshot: 250,
          quantity: line.quantity ?? 1,
        })),
      },
    },
    include: { items: true },
  });
}

/** Deletes factory orders with their items, payments, refunds and audit records. */
export async function deleteTestOrders(): Promise<void> {
  const where = { order: { email: { endsWith: TEST_EMAIL_DOMAIN } } };
  const orders = await prisma.order.findMany({
    where: where.order,
    select: { id: true },
  });
  await prisma.auditLog.deleteMany({
    where: { entity: 'order', entityId: { in: orders.map(({ id }) => id) } },
  });
  await prisma.refund.deleteMany({ where: { payment: where } });
  await prisma.payment.deleteMany({ where });
  await prisma.licenseKey.deleteMany({ where: { orderItem: where } });
  await prisma.order.deleteMany({ where: { email: { endsWith: TEST_EMAIL_DOMAIN } } });
}
