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
  /** The payment behind a paid invoice (`qrpy_…`, `ewc_…`), which refunds name. */
  payment_id: z.string().optional(),
});

export type XenditInvoice = z.infer<typeof invoiceSchema>;

/** The invoice callback: the invoice's fields, without its page and expiry. */
export const invoiceCallbackSchema = invoiceSchema
  .omit({ invoice_url: true, expiry_date: true })
  .loose();

export type XenditInvoiceCallback = z.infer<typeof invoiceCallbackSchema>;

export const errorSchema = z.object({ error_code: z.string(), message: z.string() });

export const REFUND_STATUSES = ['PENDING', 'SUCCEEDED', 'FAILED'] as const;

/** A refund (Payments API v3), as creating or reading one returns it. */
export const refundSchema = z.object({
  refund_id: z.string().min(1),
  reference_id: z.string(),
  status: z.enum(REFUND_STATUSES),
  failure_code: z.string().nullish(),
});

/** The refund callback: `refund.succeeded` or `refund.failed`, with the refund as `data`. */
export const refundCallbackSchema = z
  .object({
    event: z.enum(['refund.succeeded', 'refund.failed']),
    data: refundSchema.loose(),
  })
  .loose();
