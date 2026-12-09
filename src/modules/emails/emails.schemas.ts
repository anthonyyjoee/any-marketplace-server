import { z } from 'zod';

/** An email waiting in the queue, rendered when it was queued. */
export const queuedEmail = z.object({
  to: z.array(z.email()).min(1),
  subject: z.string().min(1).max(200),
  html: z.string().min(1),
  text: z.string().min(1),
  replyTo: z.email().optional(),
});

export type QueuedEmail = z.infer<typeof queuedEmail>;

/** The queue emails wait in; `src/jobs/emails.send.job.ts` sends them. */
export const EMAIL_QUEUE = { name: 'emails.send', payload: queuedEmail };
