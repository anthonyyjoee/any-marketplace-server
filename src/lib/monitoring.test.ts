import type { ErrorEvent } from '@sentry/node';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const env = vi.hoisted(() => ({
  NODE_ENV: 'production',
  SENTRY_DSN: undefined as string | undefined,
  SENTRY_ENVIRONMENT: undefined as string | undefined,
  RENDER_GIT_COMMIT: undefined as string | undefined,
}));
const scope = vi.hoisted(() => ({ setTag: vi.fn() }));
const sentry = vi.hoisted(() => ({
  init: vi.fn(),
  captureException: vi.fn(),
  flush: vi.fn(() => Promise.resolve(true)),
  withScope: vi.fn((callback: (s: typeof scope) => void) => callback(scope)),
}));

vi.mock('@/config/env', () => ({ env }));
vi.mock('@sentry/node', () => sentry);

/** A fresh copy of the module, since reporting is switched on once per process. */
const load = async () => {
  vi.resetModules();
  return import('./monitoring');
};

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(env, { SENTRY_DSN: undefined, SENTRY_ENVIRONMENT: undefined });
});

describe('monitoring', () => {
  it('stays off without a DSN, and reporting then does nothing', async () => {
    const { initMonitoring, reportError, flushMonitoring } = await load();

    expect(initMonitoring()).toBe(false);
    reportError(new Error('boom'));
    await flushMonitoring();

    expect(sentry.init).not.toHaveBeenCalled();
    expect(sentry.captureException).not.toHaveBeenCalled();
    expect(sentry.flush).not.toHaveBeenCalled();
  });

  it('reports errors only, scrubbed, tagged with where they happened', async () => {
    Object.assign(env, {
      SENTRY_DSN: 'https://key@o1.ingest.sentry.io/1',
      SENTRY_ENVIRONMENT: 'staging',
      RENDER_GIT_COMMIT: 'abc123',
    });
    const { initMonitoring, reportError, flushMonitoring, scrubEvent } = await load();

    expect(initMonitoring()).toBe(true);
    expect(initMonitoring()).toBe(true);
    expect(sentry.init).toHaveBeenCalledTimes(1);
    expect(sentry.init).toHaveBeenCalledWith(
      expect.objectContaining({
        environment: 'staging',
        release: 'abc123',
        dataCollection: expect.objectContaining({ userInfo: false, httpBodies: [] }) as object,
        tracesSampleRate: 0,
        beforeSend: scrubEvent,
      }),
    );

    const error = new Error('boom');
    reportError(error, { requestId: 'req-1', method: 'POST', route: '/api/v1/checkout' });
    reportError(error, { job: 'orders.release-expired' });
    await flushMonitoring();

    expect(sentry.captureException).toHaveBeenCalledWith(error);
    expect(scope.setTag).toHaveBeenCalledWith('request_id', 'req-1');
    expect(scope.setTag).toHaveBeenCalledWith('route', '/api/v1/checkout');
    expect(scope.setTag).toHaveBeenCalledWith('job', 'orders.release-expired');
    expect(sentry.flush).toHaveBeenCalled();
  });
});

describe('scrubbing', () => {
  it('masks emails and Indonesian phone numbers, but not amounts or order numbers', async () => {
    const { scrubText } = await load();

    expect(scrubText('No order for siti.rahma@example.co.id (+6281234567890, 081234567890)')).toBe(
      'No order for [email] ([phone], [phone])',
    );
    expect(scrubText('INV-20261209-0001 total 1500000')).toBe('INV-20261209-0001 total 1500000');
  });

  it('masks tokens in paths and drops query strings, keeping ids', async () => {
    const { scrubUrl } = await load();

    expect(
      scrubUrl('https://api.example.test/api/v1/orders/status/Abc_def-1234567890abcdefXYZ?x=1'),
    ).toBe('https://api.example.test/api/v1/orders/status/:token');
    expect(scrubUrl('/api/v1/admin/products/7c9e6679-7425-40de-944b-e07fc1f90ae7#top')).toBe(
      '/api/v1/admin/products/7c9e6679-7425-40de-944b-e07fc1f90ae7',
    );
  });

  it('keeps only the method and path of the request, and nothing of the user', async () => {
    const { scrubEvent } = await load();
    const event: ErrorEvent = {
      type: undefined,
      message: 'Lookup by budi@example.com',
      user: { email: 'budi@example.com', ip_address: '203.0.113.9' },
      request: {
        method: 'POST',
        url: 'https://api.example.test/api/v1/orders/lookup?email=budi@example.com',
        data: { email: 'budi@example.com' },
        headers: { authorization: 'Bearer secret', cookie: 'cart_token=abc' },
        cookies: { cart_token: 'abc' },
        query_string: 'email=budi@example.com',
      },
      exception: { values: [{ type: 'Error', value: 'Phone 081234567890 refused' }] },
      breadcrumbs: [
        {
          message: 'sent to budi@example.com',
          data: { url: '/api/v1/downloads/Abc_def-1234567890abcdefXYZ?sig=1', 'http.query': 'a' },
        },
      ],
    };

    expect(scrubEvent(event)).toEqual({
      type: undefined,
      message: 'Lookup by [email]',
      request: { method: 'POST', url: 'https://api.example.test/api/v1/orders/lookup' },
      exception: { values: [{ type: 'Error', value: 'Phone [phone] refused' }] },
      breadcrumbs: [{ message: 'sent to [email]', data: { url: '/api/v1/downloads/:token' } }],
    });
  });
});
