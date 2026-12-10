import { env } from '@/config/env';
import { logger } from '@/lib/logger';
import { DEMO_ADDRESS, DEMO_CUSTOMER_EMAIL, DEMO_PROFILES } from '@seed/demo-accounts';
import { demoCategories, demoProducts } from '@seed/demo-data';

import {
  clearActivity,
  findAccountIds,
  removeExtraCatalog,
  restoreDemoCatalog,
  restoreProfile,
} from './demo.repository';
import type { DemoCatalog } from './demo.repository';

export const DEMO_CATALOG: DemoCatalog = {
  categorySlugs: demoCategories.map((category) => category.slug.id),
  productSlugs: demoProducts.map((product) => product.slug.id),
  skus: demoProducts.flatMap((product) => product.variants.map((variant) => variant.sku)),
  assetKeys: demoProducts.flatMap((product) => (product.asset ? [product.asset.storageKey] : [])),
};

export type DemoResetResult = {
  orders: number;
  carts: number;
  auditLogs: number;
  products: number;
  categories: number;
  images: number;
  files: number;
  accounts: number;
};

/**
 * Puts the live demo back as the seed made it: visitors' orders, carts and the audit trail go,
 * the catalog and landing page come back, and the demo logins get their profiles and address
 * back. Store and shipping settings, and accounts visitors made, are kept. Does nothing unless
 * DEMO_RESET is on. Safe to run twice.
 */
export async function resetDemoData(): Promise<DemoResetResult | null> {
  if (!env.DEMO_RESET) return null;

  const activity = await clearActivity();
  const extra = await removeExtraCatalog(DEMO_CATALOG);
  const { images, files } = await restoreDemoCatalog();

  const ids = await findAccountIds(Object.keys(DEMO_PROFILES));
  for (const [email, profile] of Object.entries(DEMO_PROFILES)) {
    const id = ids.get(email);
    if (!id) continue;
    await restoreProfile(id, profile, email === DEMO_CUSTOMER_EMAIL ? [DEMO_ADDRESS] : []);
  }

  const result = { ...activity, ...extra, images, files, accounts: ids.size };
  logger.info(result, 'demo data reset');
  return result;
}
