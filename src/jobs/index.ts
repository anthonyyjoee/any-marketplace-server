import { sendEmailJob } from './emails.send.job';
import type { JobDefinition } from './job';
import { reconcilePaymentsJob } from './orders.reconcile-payments.job';
import { releaseExpiredOrdersJob } from './orders.release-expired.job';

/** Every background job the API runs. Add new ones here (docs/how-to/add-background-job.md). */
export const jobs: readonly JobDefinition[] = [
  releaseExpiredOrdersJob,
  reconcilePaymentsJob,
  sendEmailJob,
];
