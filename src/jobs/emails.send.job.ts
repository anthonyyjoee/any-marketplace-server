import { EMAIL_QUEUE } from '@/modules/emails/emails.schemas';
import { sendQueuedEmail } from '@/modules/emails/emails.service';

import { defineJob } from './job';

/** Sends one queued email; retried with backoff while the provider fails (NTF-1). */
export const sendEmailJob = defineJob({
  ...EMAIL_QUEUE,
  retry: { limit: 5, backoff: true },
  async handler(email, { jobId }) {
    await sendQueuedEmail(email, jobId);
  },
});
