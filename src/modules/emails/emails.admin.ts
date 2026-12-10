import type { OrderSummary } from '@/modules/orders/orders.summary';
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
