import * as Sentry from '@sentry/node';
import type { Breadcrumb, ErrorEvent } from '@sentry/node';

import { env } from '@/config/env';

/*
 * Error reports to Sentry, when SENTRY_DSN is set. Only errors are sent (no tracing), and never
 * what identifies a customer: request bodies, headers, cookies and query strings are dropped,
 * tokens in paths and emails or phone numbers in messages are masked.
 */

/** What a report is tagged with, to find it in the logs. */
export type ErrorContext = {
  requestId?: string;
  method?: string;
  /** The route pattern, e.g. `/api/v1/orders/:number`; never the URL with its values. */
  route?: string;
  job?: string;
};

const EMAIL = /[^\s@<>"'(),;:]+@[^\s@<>"'(),;:]+\.[a-z]{2,}/gi;
// Indonesian numbers as people type them (+62…, 62…, 08…), 9–15 digits in all.
const PHONE = /(?:\+?62|\b0)8\d{7,12}\b/g;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Order status, download and other links carry long random tokens in their paths.
const TOKEN = /^[\w-]{24,}$/;

let enabled = false;

/** Masks emails and phone numbers in free text. */
export function scrubText(text: string): string {
  return text.replace(EMAIL, '[email]').replace(PHONE, '[phone]');
}

/** A URL's path with tokens masked, without its query string or fragment. */
export function scrubUrl(url: string): string {
  const path = url.replace(/[?#].*$/, '');
  return path
    .split('/')
    .map((segment) => (TOKEN.test(segment) && !UUID.test(segment) ? ':token' : segment))
    .join('/');
}

function scrubBreadcrumb(breadcrumb: Breadcrumb): Breadcrumb {
  const data = breadcrumb.data && { ...breadcrumb.data };
  if (data && typeof data.url === 'string') data.url = scrubUrl(data.url);
  if (data) delete data['http.query'];
  return {
    ...breadcrumb,
    ...(breadcrumb.message && { message: scrubText(breadcrumb.message) }),
    ...(data && { data }),
  };
}

/** The event as it may leave the server. */
export function scrubEvent(event: ErrorEvent): ErrorEvent {
  const scrubbed: ErrorEvent = { ...event };
  delete scrubbed.user;
  if (scrubbed.request) {
    scrubbed.request = {
      ...(scrubbed.request.method && { method: scrubbed.request.method }),
      ...(scrubbed.request.url && { url: scrubUrl(scrubbed.request.url) }),
    };
  }
  if (scrubbed.message) scrubbed.message = scrubText(scrubbed.message);
  if (scrubbed.exception?.values) {
    scrubbed.exception = {
      ...scrubbed.exception,
      values: scrubbed.exception.values.map((value) => ({
        ...value,
        ...(value.value && { value: scrubText(value.value) }),
      })),
    };
  }
  if (scrubbed.breadcrumbs) scrubbed.breadcrumbs = scrubbed.breadcrumbs.map(scrubBreadcrumb);
  return scrubbed;
}

/** Starts reporting if SENTRY_DSN is set; call once, before anything can fail. */
export function initMonitoring(): boolean {
  if (!env.SENTRY_DSN || enabled) return enabled;
  Sentry.init({
    dsn: env.SENTRY_DSN,
    environment: env.SENTRY_ENVIRONMENT ?? env.NODE_ENV,
    ...(env.RENDER_GIT_COMMIT && { release: env.RENDER_GIT_COMMIT }),
    // Collect nothing about the client; `beforeSend` also scrubs what an error carries itself.
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
    },
    tracesSampleRate: 0,
    beforeSend: scrubEvent,
    beforeBreadcrumb: scrubBreadcrumb,
  });
  enabled = true;
  return enabled;
}

/** Reports an error the API couldn't handle; does nothing while reporting is off. */
export function reportError(error: unknown, context: ErrorContext = {}): void {
  if (!enabled) return;
  Sentry.withScope((scope) => {
    if (context.requestId) scope.setTag('request_id', context.requestId);
    if (context.method) scope.setTag('method', context.method);
    if (context.route) scope.setTag('route', context.route);
    if (context.job) scope.setTag('job', context.job);
    Sentry.captureException(error);
  });
}

/** Sends the reports still queued, before the process exits. */
export async function flushMonitoring(timeoutMs = 2000): Promise<void> {
  if (enabled) await Sentry.flush(timeoutMs);
}
