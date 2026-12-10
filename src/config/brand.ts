/**
 * What identifies the store in emails and invoices. The name and contact are only the defaults:
 * once the admin saves the store settings, those are used instead. Keep it in step with the
 * store's own `src/config/brand.ts` (name, colour, contact) and its public/brand/ files, and with
 * the auth email templates in supabase/templates/.
 */
export const brand = {
  name: 'Any Marketplace',
  /** On the store's site. A PNG: mail apps don't all show SVG. */
  logoPath: '/brand/icon.png',
  /** Buttons and headings; the store theme's --primary. */
  primaryColor: '#006768',
  contact: {
    email: 'halo@example.com',
    /** E.164. */
    whatsapp: '+6280000000000',
    address: 'Jakarta, Indonesia',
  },
} as const;
