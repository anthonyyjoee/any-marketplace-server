import { brand } from '@/config/brand';
import { env } from '@/config/env';
import type { Locale } from '@/lib/localized';
import type { StoreProfile } from '@/modules/settings/settings.service';

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/** Text made safe to put in HTML. Every value from the database goes through this. */
export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => ESCAPES[char] ?? char);
}

const FOOTER: Record<Locale, string> = {
  id: 'Ada pertanyaan? Balas email ini atau hubungi kami di',
  en: 'Questions? Reply to this email or contact us at',
};

export type EmailLayout = {
  locale: Locale;
  /** The line mail apps show after the subject in the inbox. */
  preview: string;
  heading: string;
  /** HTML, with every value already escaped. */
  body: string;
  /** The main button. */
  action?: { label: string; url: string };
  /** Named in the header and footer. */
  store: StoreProfile;
};

/**
 * Wraps an email's content in the store's frame: logo, heading, button and footer. Tables and
 * inline styles, which every mail app renders.
 */
export function renderEmail(layout: EmailLayout): string {
  const { locale, preview, heading, body, action, store } = layout;
  const color = brand.primaryColor;
  const button = action
    ? `<p style="margin:24px 0"><a href="${escapeHtml(action.url)}" style="background:${color};color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:6px;display:inline-block;font-weight:600">${escapeHtml(action.label)}</a></p>`
    : '';
  return `<!DOCTYPE html>
<html lang="${locale}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(heading)}</title></head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:Arial,Helvetica,sans-serif;color:#18181b">
<div style="display:none;max-height:0;overflow:hidden">${escapeHtml(preview)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5">
<tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:8px">
<tr><td style="padding:24px 32px;border-bottom:3px solid ${color}">
<a href="${escapeHtml(env.STORE_URL)}" style="text-decoration:none;color:${color};font-size:20px;font-weight:700"><img src="${escapeHtml(env.STORE_URL + brand.logoPath)}" width="32" height="32" alt="" style="vertical-align:middle;border:0;margin-right:8px">${escapeHtml(store.name)}</a>
</td></tr>
<tr><td style="padding:32px;font-size:15px;line-height:1.6">
<h1 style="margin:0 0 16px;font-size:22px;color:#18181b">${escapeHtml(heading)}</h1>
${body}
${button}
</td></tr>
<tr><td style="padding:20px 32px;background:#fafafa;border-radius:0 0 8px 8px;font-size:13px;color:#71717a">
${FOOTER[locale]} <a href="mailto:${escapeHtml(store.email)}" style="color:${color}">${escapeHtml(store.email)}</a>.<br>
${escapeHtml(store.name)} · ${escapeHtml(store.address)}
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}
