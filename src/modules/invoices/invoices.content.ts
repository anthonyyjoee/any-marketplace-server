import { brand } from '@/config/brand';
import type { Locale } from '@/lib/localized';
import { addressLines, itemLabel, jakartaTime, rupiah } from '@/modules/emails/emails.format';
import type { OrderSummary } from '@/modules/orders/orders.summary';

const WORDS = {
  id: {
    title: 'INVOICE',
    number: 'Nomor invoice',
    date: 'Tanggal bayar',
    status: 'Status',
    paid: 'LUNAS',
    method: 'Dibayar dengan',
    billTo: 'Ditagihkan kepada',
    shipTo: 'Dikirim ke',
    item: 'Produk',
    quantity: 'Jml',
    price: 'Harga',
    amount: 'Jumlah',
    subtotal: 'Subtotal',
    shipping: 'Ongkos kirim',
    total: 'Total',
    thanks: `Terima kasih telah berbelanja di ${brand.name}.`,
  },
  en: {
    title: 'INVOICE',
    number: 'Invoice number',
    date: 'Paid on',
    status: 'Status',
    paid: 'PAID',
    method: 'Paid with',
    billTo: 'Billed to',
    shipTo: 'Shipped to',
    item: 'Item',
    quantity: 'Qty',
    price: 'Price',
    amount: 'Amount',
    subtotal: 'Subtotal',
    shipping: 'Shipping',
    total: 'Total',
    thanks: `Thank you for shopping at ${brand.name}.`,
  },
} satisfies Record<Locale, Record<string, string>>;

export type InvoiceContent = {
  locale: Locale;
  title: string;
  /** Label and value pairs under the title: number, date, status, method. */
  facts: [string, string][];
  parties: { title: string; lines: string[] }[];
  columns: [string, string, string, string];
  rows: [string, string, string, string][];
  totals: [string, string][];
  footer: string[];
};

/**
 * What an order's invoice says, in the order's language (ACC-2): the invoice number is the order
 * number, and there is no tax line (the business isn't a PKP).
 */
export function invoiceContent(order: OrderSummary): InvoiceContent {
  const { locale } = order;
  const words = WORDS[locale];
  const paidAt = order.paidAt ?? order.createdAt;
  const shipping = [order.courier?.toUpperCase(), order.courierService].filter(Boolean).join(' ');
  return {
    locale,
    title: words.title,
    facts: [
      [words.number, order.number],
      [words.date, jakartaTime(paidAt, locale)],
      [words.status, words.paid],
      ...(order.payment?.method ? [[words.method, order.payment.method] as [string, string]] : []),
    ],
    parties: [
      { title: words.billTo, lines: [order.name, order.email, order.phone] },
      ...(order.shippingAddress ? [{ title: words.shipTo, lines: addressLines(order) }] : []),
    ],
    columns: [words.item, words.quantity, words.price, words.amount],
    rows: order.items.map((item) => [
      itemLabel(item, locale),
      String(item.quantity),
      rupiah(item.price),
      rupiah(item.price * BigInt(item.quantity)),
    ]),
    totals: [
      [words.subtotal, rupiah(order.subtotal)],
      ...(order.shippingAddress
        ? [
            [
              shipping ? `${words.shipping} (${shipping})` : words.shipping,
              rupiah(order.shippingCost),
            ] as [string, string],
          ]
        : []),
      [words.total, rupiah(order.total)],
    ],
    footer: [
      words.thanks,
      [brand.contact.email, brand.contact.whatsapp, brand.contact.address].join(' · '),
    ],
  };
}
