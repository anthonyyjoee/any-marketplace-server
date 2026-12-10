import { z } from 'zod';

/** The emails about an order (NTF-1, NTF-2). */
export const ORDER_EMAILS = [
  'order.received',
  'order.paid',
  'order.shipped',
  'order.digital',
  'admin.new-order',
  'admin.low-keys',
] as const;

export type OrderEmail = (typeof ORDER_EMAILS)[number];

/**
 * An email waiting in the queue: which one, about which order. It is written when it is sent,
 * so nothing personal or secret (license keys) waits in the queue's table.
 */
export const queuedEmail = z.object({
  template: z.enum(ORDER_EMAILS),
  orderId: z.uuid(),
});

export type QueuedEmail = z.infer<typeof queuedEmail>;

/** The queue emails wait in; `src/jobs/emails.send.job.ts` sends them. */
export const EMAIL_QUEUE = { name: 'emails.send', payload: queuedEmail };
