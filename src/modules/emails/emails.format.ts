import type { Locale } from '@/lib/localized';
import type { OrderSummary, OrderSummaryItem } from '@/modules/orders/orders.summary';
import { FLAT_RATE_COURIER } from '@/modules/shipping/shipping.constants';

import { escapeHtml } from './emails.layout';

const RUPIAH = new Intl.NumberFormat('id-ID');

/** `Rp 70.000`, the way Indonesian shops write prices in both languages. */
export function rupiah(amount: bigint): string {
  return `Rp ${RUPIAH.format(amount)}`;
}

/** A moment in the store's time zone: `10 Desember 2026 pukul 14.30 WIB`. */
export function jakartaTime(date: Date, locale: Locale): string {
  const formatted = new Intl.DateTimeFormat(locale === 'id' ? 'id-ID' : 'en-GB', {
    dateStyle: 'long',
    timeStyle: 'short',
    timeZone: 'Asia/Jakarta',
  }).format(date);
  return `${formatted} WIB`;
}

/** The item's name with its chosen options: `Kopi Gayo (250 g, Biji)`. */
export function itemLabel(item: OrderSummaryItem, locale: Locale): string {
  const options = item.options.map((option) => option.value[locale]).join(', ');
  return options ? `${item.name[locale]} (${options})` : item.name[locale];
}

const TOTALS: Record<Locale, { subtotal: string; shipping: string; total: string }> = {
  id: { subtotal: 'Subtotal', shipping: 'Ongkos kirim', total: 'Total' },
  en: { subtotal: 'Subtotal', shipping: 'Shipping', total: 'Total' },
};

function totalsOf(order: OrderSummary, locale: Locale): [string, string][] {
  const words = TOTALS[locale];
  return [
    [words.subtotal, rupiah(order.subtotal)],
    ...(order.shippingAddress
      ? [[words.shipping, rupiah(order.shippingCost)] as [string, string]]
      : []),
    [words.total, rupiah(order.total)],
  ];
}

const cell = 'padding:8px 0;border-bottom:1px solid #e4e4e7';

/** The order's items and totals as an HTML table. */
export function itemsHtml(order: OrderSummary, locale: Locale): string {
  const rows = order.items
    .map(
      (item) =>
        `<tr><td style="${cell}">${escapeHtml(itemLabel(item, locale))} × ${item.quantity}</td>` +
        `<td style="${cell};text-align:right;white-space:nowrap">${rupiah(item.price * BigInt(item.quantity))}</td></tr>`,
    )
    .join('');
  const totals = totalsOf(order, locale)
    .map(
      ([label, amount], index, all) =>
        `<tr><td style="padding:4px 0${index === all.length - 1 ? ';font-weight:700' : ''}">${label}</td>` +
        `<td style="padding:4px 0;text-align:right${index === all.length - 1 ? ';font-weight:700' : ''}">${amount}</td></tr>`,
    )
    .join('');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:16px 0">${rows}${totals}</table>`;
}

/** The order's items and totals as plain text. */
export function itemsText(order: OrderSummary, locale: Locale): string {
  const lines = order.items.map(
    (item) =>
      `- ${itemLabel(item, locale)} × ${item.quantity}: ${rupiah(item.price * BigInt(item.quantity))}`,
  );
  const totals = totalsOf(order, locale).map(([label, amount]) => `${label}: ${amount}`);
  return [...lines, '', ...totals].join('\n');
}

const FLAT_RATE = { id: 'Tarif flat', en: 'Flat rate' } satisfies Record<Locale, string>;

/** The courier and its service (`JNE REG`), or the flat rate by name; empty without a courier. */
export function courierLabel(order: OrderSummary, locale: Locale): string {
  if (order.courier === FLAT_RATE_COURIER) return FLAT_RATE[locale];
  return [order.courier?.toUpperCase(), order.courierService].filter(Boolean).join(' ');
}

/** The shipping address as lines: recipient, street, area, city and postal code. */
export function addressLines(order: OrderSummary): string[] {
  const address = order.shippingAddress;
  if (!address) return [];
  const area = [address.subdistrict, address.district].filter(Boolean).join(', ');
  return [
    `${address.recipient} (${address.phone})`,
    address.line,
    area,
    `${address.city}, ${address.province} ${address.postalCode}`,
  ];
}
