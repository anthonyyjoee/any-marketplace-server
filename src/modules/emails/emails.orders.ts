import type { Locale } from '@/lib/localized';
import { getDeliveries } from '@/modules/downloads/downloads.delivery';
import { renderInvoice } from '@/modules/invoices/invoices.pdf';
import type { OrderSummary } from '@/modules/orders/orders.summary';
import { getAdminContacts } from '@/modules/profiles/profiles.service';
import type { EmailMessage } from '@/providers/email/email.provider';

import { composeEmail, paragraph, section } from './emails.compose';
import type { Block } from './emails.compose';
import {
  addressLines,
  itemLabel,
  itemsHtml,
  itemsText,
  jakartaTime,
  rupiah,
} from './emails.format';
import { escapeHtml } from './emails.layout';
import { storeLinks } from './emails.links';

/** One email to send; `key` tells apart the emails of one queued job (admins by language). */
export type OutgoingEmail = { key: string; message: EmailMessage };

const t = <T>(copy: Record<Locale, T>, locale: Locale): T => copy[locale];

function orderLink(order: OrderSummary): string {
  return order.userId
    ? storeLinks.accountOrder(order.locale, order.number)
    : storeLinks.orderLookup(order.locale, order.number);
}

const items = (order: OrderSummary, locale: Locale): Block => ({
  html: itemsHtml(order, locale),
  text: itemsText(order, locale),
});

const SHIP_TO: Record<Locale, string> = { id: 'Dikirim ke', en: 'Shipping to' };
const VIEW_ORDER: Record<Locale, string> = { id: 'Lihat pesanan', en: 'View order' };

function received(order: OrderSummary): OutgoingEmail[] {
  const { payment, locale, number } = order;
  // Paid or cancelled before this went out: asking to pay would be wrong.
  if (order.status !== 'pending_payment' || !payment?.checkoutUrl || !payment.expiresAt) return [];
  const until = jakartaTime(payment.expiresAt, locale);
  const copy = t(
    {
      id: {
        subject: `Selesaikan pembayaran pesanan ${number}`,
        heading: `Terima kasih, ${order.name}!`,
        preview: `Bayar sebelum ${until} agar pesanan tidak dibatalkan.`,
        intro: `Pesanan ${number} sudah kami terima. Selesaikan pembayaran sebelum ${until}; setelah itu pesanan dibatalkan otomatis.`,
        action: 'Bayar sekarang',
      },
      en: {
        subject: `Complete the payment for order ${number}`,
        heading: `Thank you, ${order.name}!`,
        preview: `Pay before ${until} to keep your order.`,
        intro: `We've received order ${number}. Please pay before ${until}; after that, the order is cancelled automatically.`,
        action: 'Pay now',
      },
    },
    locale,
  );
  return [
    {
      key: 'customer',
      message: composeEmail({
        to: [order.email],
        locale,
        subject: copy.subject,
        preview: copy.preview,
        heading: copy.heading,
        blocks: [paragraph(copy.intro), items(order, locale)],
        action: { label: copy.action, url: payment.checkoutUrl },
      }),
    },
  ];
}

const PAID_STATUSES = new Set(['paid', 'processing', 'shipped', 'delivered', 'completed']);

async function paid(order: OrderSummary): Promise<OutgoingEmail[]> {
  if (!PAID_STATUSES.has(order.status)) return [];
  const { locale, number } = order;
  const method = order.payment?.method;
  const ships = order.items.some((item) => item.type === 'physical');
  const digital = order.items.some((item) => item.type === 'digital');
  const copy = t(
    {
      id: {
        subject: `Pembayaran pesanan ${number} diterima`,
        heading: 'Pembayaran diterima',
        preview: `Terima kasih! Pesanan ${number} sudah lunas.`,
        intro: `Terima kasih, ${order.name}. Pembayaran pesanan ${number}${method ? ` (${method})` : ''} sudah kami terima.`,
        invoice: 'Invoice pesanan ini terlampir.',
        ships: 'Kami sedang menyiapkan pesanan Anda dan akan mengabari saat paket dikirim.',
        digital: 'Produk digital Anda kami kirim dalam email terpisah.',
      },
      en: {
        subject: `Payment received for order ${number}`,
        heading: 'Payment received',
        preview: `Thank you! Order ${number} is paid.`,
        intro: `Thank you, ${order.name}. We've received the payment for order ${number}${method ? ` (${method})` : ''}.`,
        invoice: 'The invoice for this order is attached.',
        ships: "We're preparing your order and will let you know when it ships.",
        digital: 'Your digital products come in a separate email.',
      },
    },
    locale,
  );
  const blocks = [
    paragraph(`${copy.intro} ${copy.invoice}`),
    ...(ships ? [paragraph(copy.ships)] : []),
    ...(digital ? [paragraph(copy.digital)] : []),
    items(order, locale),
    ...(ships ? [section(t(SHIP_TO, locale), addressLines(order))] : []),
  ];
  return [
    {
      key: 'customer',
      message: composeEmail({
        to: [order.email],
        locale,
        subject: copy.subject,
        preview: copy.preview,
        heading: copy.heading,
        blocks,
        action: { label: t(VIEW_ORDER, locale), url: orderLink(order) },
        attachments: [{ filename: `${number}.pdf`, content: await renderInvoice(order) }],
      }),
    },
  ];
}

function shipped(order: OrderSummary): OutgoingEmail[] {
  if (order.status !== 'shipped' || !order.trackingNo) return [];
  const { locale, number } = order;
  const courier = [order.courier?.toUpperCase(), order.courierService].filter(Boolean).join(' ');
  const copy = t(
    {
      id: {
        subject: `Pesanan ${number} sudah dikirim`,
        heading: 'Pesanan Anda dalam perjalanan',
        intro: `Pesanan ${number} sudah kami serahkan ke kurir.`,
        courier: 'Kurir',
        tracking: 'Nomor resi',
        action: 'Lacak pesanan',
      },
      en: {
        subject: `Order ${number} has shipped`,
        heading: 'Your order is on its way',
        intro: `We've handed order ${number} to the courier.`,
        courier: 'Courier',
        tracking: 'Tracking number',
        action: 'Track order',
      },
    },
    locale,
  );
  return [
    {
      key: 'customer',
      message: composeEmail({
        to: [order.email],
        locale,
        subject: copy.subject,
        preview: `${courier}: ${order.trackingNo}`,
        heading: copy.heading,
        blocks: [
          paragraph(copy.intro),
          section(copy.courier, [courier]),
          section(copy.tracking, [order.trackingNo]),
          section(t(SHIP_TO, locale), addressLines(order)),
        ],
        action: { label: copy.action, url: orderLink(order) },
      }),
    },
  ];
}

async function digital(order: OrderSummary): Promise<OutgoingEmail[]> {
  if (!PAID_STATUSES.has(order.status)) return [];
  const deliveries = await getDeliveries(order.id);
  if (deliveries.length === 0) return [];
  const { locale, number } = order;
  const copy = t(
    {
      id: {
        subject: `Produk digital pesanan ${number}`,
        heading: 'Produk digital Anda siap',
        preview: 'Unduh file dan simpan kunci lisensi Anda.',
        intro: `Berikut produk digital dari pesanan ${number}.`,
        download: 'Unduh',
        limit: 'Setiap file bisa diunduh hingga 5 kali.',
        keys: 'Kunci lisensi',
        missing: (count: number) => `${count} kunci lisensi lagi akan kami kirim segera.`,
      },
      en: {
        subject: `Your digital products from order ${number}`,
        heading: 'Your digital products are ready',
        preview: 'Download your files and keep your license keys.',
        intro: `Here are the digital products from order ${number}.`,
        download: 'Download',
        limit: 'Each file can be downloaded up to 5 times.',
        keys: 'License keys',
        missing: (count: number) => `We'll send ${count} more license key(s) soon.`,
      },
    },
    locale,
  );
  const names = new Map(order.items.map((item) => [item.id, itemLabel(item, locale)]));
  const blocks: Block[] = [paragraph(copy.intro)];
  for (const delivery of deliveries) {
    const name = names.get(delivery.orderItemId) ?? '';
    const files = delivery.files.map(
      (file) =>
        `${escapeHtml(file.filename)}: <a href="${escapeHtml(file.url)}">${copy.download}</a>`,
    );
    const keys = delivery.keys.map(
      (key) =>
        `<code style="font-size:14px;background:#f4f4f5;padding:2px 6px">${escapeHtml(key)}</code>`,
    );
    blocks.push({
      html:
        `<p style="margin:16px 0 4px;font-weight:700">${escapeHtml(name)}</p>` +
        `<p style="margin:0 0 12px">${[...files, ...(keys.length ? [`${copy.keys}:`, ...keys] : [])].join('<br>')}</p>` +
        (delivery.missingKeys > 0
          ? `<p style="margin:0 0 12px">${escapeHtml(copy.missing(delivery.missingKeys))}</p>`
          : ''),
      text: [
        `${name}:`,
        ...delivery.files.map((file) => `${file.filename}: ${file.url}`),
        ...(delivery.keys.length ? [`${copy.keys}:`, ...delivery.keys] : []),
        ...(delivery.missingKeys > 0 ? [copy.missing(delivery.missingKeys)] : []),
      ].join('\n'),
    });
  }
  if (deliveries.some((delivery) => delivery.files.length > 0)) blocks.push(paragraph(copy.limit));
  return [
    {
      key: 'customer',
      message: composeEmail({
        to: [order.email],
        locale,
        subject: copy.subject,
        preview: copy.preview,
        heading: copy.heading,
        blocks,
        action: { label: t(VIEW_ORDER, locale), url: orderLink(order) },
      }),
    },
  ];
}

async function newOrderForAdmins(order: OrderSummary): Promise<OutgoingEmail[]> {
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

/** The emails a template makes for the order as it is now; none when it no longer applies. */
export const ORDER_EMAIL_BUILDERS = {
  'order.received': received,
  'order.paid': paid,
  'order.shipped': shipped,
  'order.digital': digital,
  'admin.new-order': newOrderForAdmins,
} satisfies Record<string, (order: OrderSummary) => OutgoingEmail[] | Promise<OutgoingEmail[]>>;
