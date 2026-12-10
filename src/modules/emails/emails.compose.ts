import type { Locale } from '@/lib/localized';
import type { OrderSummary } from '@/modules/orders/orders.summary';
import type { StoreProfile } from '@/modules/settings/settings.service';
import type { EmailAttachment, EmailMessage } from '@/providers/email/email.provider';

import { itemsHtml, itemsText } from './emails.format';
import { escapeHtml, renderEmail } from './emails.layout';

/** One email to send; `key` tells apart the emails of one queued job (admins by language). */
export type OutgoingEmail = { key: string; message: EmailMessage };

/** The copy in the given language. */
export const t = <T>(copy: Record<Locale, T>, locale: Locale): T => copy[locale];

/** A piece of an email, written for both its HTML and its plain-text part. */
export type Block = { html: string; text: string };

/** The order's lines and totals. */
export const items = (order: OrderSummary, locale: Locale): Block => ({
  html: itemsHtml(order, locale),
  text: itemsText(order, locale),
});

export const SHIP_TO: Record<Locale, string> = { id: 'Dikirim ke', en: 'Shipping to' };

export function paragraph(text: string): Block {
  return { html: `<p style="margin:0 0 12px">${escapeHtml(text)}</p>`, text };
}

/** A small heading and lines under it, e.g. an address. */
export function section(title: string, lines: string[]): Block {
  const body = lines.map(escapeHtml).join('<br>');
  return {
    html: `<p style="margin:16px 0 4px;font-weight:700">${escapeHtml(title)}</p><p style="margin:0 0 12px">${body}</p>`,
    text: [`${title}:`, ...lines].join('\n'),
  };
}

export type EmailContent = {
  to: string[];
  locale: Locale;
  subject: string;
  preview: string;
  heading: string;
  blocks: Block[];
  action?: { label: string; url: string };
  attachments?: EmailAttachment[];
  /** Signs the email and frames it. */
  store: StoreProfile;
};

const SIGN_OFF: Record<Locale, string> = { id: 'Salam', en: 'Best regards' };

/** The email with its HTML in the store's frame and a plain-text part with the same content. */
export function composeEmail(content: EmailContent): EmailMessage {
  const { locale, action, store } = content;
  const text = [
    content.heading,
    ...content.blocks.map((block) => block.text),
    ...(action ? [`${action.label}: ${action.url}`] : []),
    `${SIGN_OFF[locale]},\n${store.name}\n${store.email}`,
  ].join('\n\n');
  return {
    to: content.to,
    subject: content.subject,
    html: renderEmail({
      locale,
      preview: content.preview,
      heading: content.heading,
      body: content.blocks.map((block) => block.html).join('\n'),
      action,
      store,
    }),
    text,
    ...(content.attachments && { attachments: content.attachments }),
  };
}
