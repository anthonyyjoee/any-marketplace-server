import { brand } from '@/config/brand';
import type { Locale } from '@/lib/localized';
import type { EmailAttachment, EmailMessage } from '@/providers/email/email.provider';

import { escapeHtml, renderEmail } from './emails.layout';

/** A piece of an email, written for both its HTML and its plain-text part. */
export type Block = { html: string; text: string };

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
};

const SIGN_OFF: Record<Locale, string> = { id: 'Salam', en: 'Best regards' };

/** The email with its HTML in the store's frame and a plain-text part with the same content. */
export function composeEmail(content: EmailContent): EmailMessage {
  const { locale, action } = content;
  const text = [
    content.heading,
    ...content.blocks.map((block) => block.text),
    ...(action ? [`${action.label}: ${action.url}`] : []),
    `${SIGN_OFF[locale]},\n${brand.name}\n${brand.contact.email}`,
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
    }),
    text,
    ...(content.attachments && { attachments: content.attachments }),
  };
}
