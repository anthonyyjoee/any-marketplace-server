import type { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/lib/db';
import { seedDemo } from '@seed/demo';
import { seedDemoContent } from '@seed/demo-content';
import { seedDemoFiles } from '@seed/demo-files';
import { seedDemoProductImages } from '@seed/demo-images';

/** What the demo catalog is made of, as the seed defines it. */
export type DemoCatalog = {
  categorySlugs: string[];
  productSlugs: string[];
  skus: string[];
  assetKeys: string[];
};

export type ActivityCleared = { orders: number; carts: number; auditLogs: number };

/**
 * Deletes everything visitors did: orders with their payments, refunds, downloads, license keys
 * and reservations, carts, Xendit callbacks and the audit trail. One transaction, so a failure
 * leaves the demo as it was.
 */
export async function clearActivity(): Promise<ActivityCleared> {
  return prisma.$transaction(async (tx) => {
    await tx.refund.deleteMany();
    await tx.payment.deleteMany();
    // License keys point at order items without cascading; the demo sells none of its own.
    await tx.licenseKey.deleteMany();
    const orders = await tx.order.deleteMany();
    const carts = await tx.cart.deleteMany();
    await tx.webhookEvent.deleteMany();
    const auditLogs = await tx.auditLog.deleteMany();
    return { orders: orders.count, carts: carts.count, auditLogs: auditLogs.count };
  });
}

export type CatalogCleared = { products: number; categories: number };

/**
 * Deletes what isn't part of the demo catalog: products, categories, variants and digital
 * assets an admin added, and every image of a demo product but its first, which the seed
 * uploaded. The seed then restores the rest.
 */
export async function removeExtraCatalog(catalog: DemoCatalog): Promise<CatalogCleared> {
  return prisma.$transaction(async (tx) => {
    const products = await tx.product.deleteMany({
      where: { slugId: { notIn: catalog.productSlugs } },
    });
    const categories = await tx.category.deleteMany({
      where: { slugId: { notIn: catalog.categorySlugs } },
    });
    await tx.productVariant.deleteMany({ where: { sku: { notIn: catalog.skus } } });
    // Pools whose variants were all deleted; the seed makes a new one for each variant it adds.
    await tx.stockPool.deleteMany({ where: { variants: { none: {} } } });
    await tx.digitalAsset.deleteMany({ where: { storageKey: { notIn: catalog.assetKeys } } });
    await tx.$executeRaw`
      DELETE FROM product_images i
      WHERE EXISTS (
        SELECT 1 FROM product_images first
        WHERE first.product_id = i.product_id
          AND (first.created_at, first.id) < (i.created_at, i.id)
      )`;
    return { products: products.count, categories: categories.count };
  });
}

/** The demo logins' profile ids, by email; a login that doesn't exist is left out. */
export async function findAccountIds(emails: readonly string[]): Promise<Map<string, string>> {
  const rows = await prisma.$queryRaw<{ id: string; email: string }[]>`
    SELECT id::text, lower(email) AS email FROM auth.users
    WHERE lower(email) = ANY(${emails.map((email) => email.toLowerCase())})`;
  return new Map(rows.map((row) => [row.email, row.id]));
}

export type DemoProfile = { role: 'customer' | 'admin'; name: string; locale: 'id' | 'en' };

export type DemoAddress = Omit<Prisma.AddressUncheckedCreateInput, 'id' | 'userId'>;

/** Puts a demo login's profile back and replaces its saved addresses with `addresses`. */
export async function restoreProfile(
  id: string,
  profile: DemoProfile,
  addresses: readonly DemoAddress[],
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.profile.update({ where: { id }, data: { ...profile, phone: null } });
    await tx.address.deleteMany({ where: { userId: id } });
    for (const address of addresses) {
      await tx.address.create({ data: { ...address, userId: id } });
    }
  });
}

/**
 * Upserts the demo catalog (prices, stock, options) and replaces the landing page with the demo
 * one, then uploads the demo image of any demo product left without one and any demo e-book file
 * missing from storage.
 */
export async function restoreDemoCatalog(): Promise<{ images: number; files: number }> {
  await seedDemo(prisma);
  await seedDemoContent(prisma, { replace: true });
  const images = await seedDemoProductImages(prisma);
  return { images, files: await seedDemoFiles(prisma) };
}
