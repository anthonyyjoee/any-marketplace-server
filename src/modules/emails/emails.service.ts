import { brand } from '@/config/brand';
import { enqueue } from '@/jobs/queue';
import type { Transaction } from '@/lib/db';
import { logger } from '@/lib/logger';
import { getEmail } from '@/providers/email/email';

import { EMAIL_QUEUE } from './emails.schemas';
import type { QueuedEmail } from './emails.schemas';

/**
 * Queues an email to be sent in the background, retried if the provider fails. Pass the
 * transaction of the change it tells about, so it's sent if and only if the change is saved.
 */
export async function queueEmail(email: QueuedEmail, tx?: Transaction): Promise<void> {
  await enqueue(EMAIL_QUEUE, { replyTo: brand.contact.email, ...email }, { tx });
}

/** Sends a queued email; the job id keeps a retry from sending it twice. */
export async function sendQueuedEmail(email: QueuedEmail, jobId: string): Promise<void> {
  const { id } = await getEmail().send(email, { idempotencyKey: `email-${jobId}` });
  logger.info({ emailId: id, subject: email.subject }, 'email sent');
}
