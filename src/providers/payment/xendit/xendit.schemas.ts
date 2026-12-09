import { z } from 'zod';

/** Xendit invoice statuses; SETTLED is PAID with the money in the merchant's balance. */
export const XENDIT_INVOICE_STATUSES = ['PENDING', 'PAID', 'SETTLED', 'EXPIRED'] as const;

export const invoiceSchema = z.object({
  id: z.string().min(1),
  external_id: z.string(),
  status: z.enum(XENDIT_INVOICE_STATUSES),
  amount: z.number().nonnegative(),
  invoice_url: z.string().url(),
  expiry_date: z.iso.datetime({ offset: true }),
  payment_method: z.string().optional(),
  payment_channel: z.string().optional(),
  paid_at: z.iso.datetime({ offset: true }).optional(),
});

export type XenditInvoice = z.infer<typeof invoiceSchema>;

/** The invoice callback: the invoice's fields, without its page and expiry. */
export const invoiceCallbackSchema = invoiceSchema
  .omit({ invoice_url: true, expiry_date: true })
  .loose();

export type XenditInvoiceCallback = z.infer<typeof invoiceCallbackSchema>;

export const errorSchema = z.object({ error_code: z.string(), message: z.string() });
