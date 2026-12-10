import { getLowKeyStock } from '@/modules/downloads/downloads.keys.service';
import type { OrderSummary } from '@/modules/orders/orders.summary';
import { LOW_KEY_THRESHOLD } from '@/modules/products/products.constants';
import { getAdminContacts } from '@/modules/profiles/profiles.service';
import type { StoreProfile } from '@/modules/settings/settings.service';

import { composeEmail, items, paragraph, section, SHIP_TO, t } from './emails.compose';
import type { OutgoingEmail } from './emails.compose';
import { addressLines, rupiah } from './emails.format';
import { storeLinks } from './emails.links';

/** Tells every admin, in their language, that an order was paid; one email per language. */
export async function newOrderForAdmins(
  order: OrderSummary,
  store: StoreProfile,
): Promise<OutgoingEmail[]> {
  const admins = await getAdminContacts();
  const byLocale = Map.groupBy(admins, (admin) => admin.locale);
  return [...byLocale].map(([locale, group]) => {
    const total = rupiah(order.total);
    const copy = t(
      {
        id: {
          subject: `Pesanan baru ${order.number}: ${total}`,
          heading: 'Pesanan baru dibayar',
          intro: `${order.name} (${order.email}) membayar pesanan ${order.number} sebesar ${total}.`,
          action: 'Buka pesanan',
        },
        en: {
          subject: `New order ${order.number}: ${total}`,
          heading: 'New paid order',
          intro: `${order.name} (${order.email}) paid ${total} for order ${order.number}.`,
          action: 'Open order',
        },
      },
      locale,
    );
    const ships = order.shippingAddress !== null;
    return {
      key: `admins-${locale}`,
      message: composeEmail({
        store,
        to: group.map((admin) => admin.email),
        locale,
        subject: copy.subject,
        preview: copy.intro,
        heading: copy.heading,
        blocks: [
          paragraph(copy.intro),
          items(order, locale),
          ...(ships ? [section(t(SHIP_TO, locale), addressLines(order))] : []),
        ],
        action: { label: copy.action, url: storeLinks.adminOrder(order.number) },
      }),
    };
  });
}

/**
 * Warns every admin, in their language, that a sale left license-key products with fewer than
 * LOW_KEY_THRESHOLD unused keys (DIG-3); one email per language. Counted when sent, so nothing is
 * sent once keys were added.
 */
export async function lowKeysForAdmins(
  order: OrderSummary,
  store: StoreProfile,
): Promise<OutgoingEmail[]> {
  const [low, admins] = await Promise.all([getLowKeyStock(order.id), getAdminContacts()]);
  if (low.length === 0) return [];
  const byLocale = Map.groupBy(admins, (admin) => admin.locale);
  return [...byLocale].map(([locale, group]) => {
    const copy = t(
      {
        id: {
          subject: `Kunci lisensi hampir habis: ${low.map((product) => product.name.id).join(', ')}`,
          heading: 'Kunci lisensi hampir habis',
          intro: `Setelah pesanan ${order.number}, produk berikut punya kurang dari ${LOW_KEY_THRESHOLD} kunci yang belum terpakai. Tambahkan kunci agar pembeli berikutnya langsung menerimanya.`,
          left: (left: number) => (left === 0 ? 'habis' : `sisa ${left}`),
          action: 'Tambah kunci',
        },
        en: {
          subject: `License keys running low: ${low.map((product) => product.name.en).join(', ')}`,
          heading: 'License keys running low',
          intro: `After order ${order.number}, these products have fewer than ${LOW_KEY_THRESHOLD} unused keys. Add keys so the next buyers get theirs straight away.`,
          left: (left: number) => (left === 0 ? 'none left' : `${left} left`),
          action: 'Add keys',
        },
      },
      locale,
    );
    const [first] = low;
    return {
      key: `admins-${locale}`,
      message: composeEmail({
        store,
        to: group.map((admin) => admin.email),
        locale,
        subject: copy.subject,
        preview: copy.intro,
        heading: copy.heading,
        blocks: [
          paragraph(copy.intro),
          section(
            copy.heading,
            low.map((product) => `${product.name[locale]}: ${copy.left(product.left)}`),
          ),
        ],
        ...(first && {
          action: { label: copy.action, url: storeLinks.adminProduct(first.productId) },
        }),
      }),
    };
  });
}
