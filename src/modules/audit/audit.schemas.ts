import { z } from 'zod';

import { paginationQuery } from '@/lib/pagination';
import { bearerAuth, errorResponses, pageResponse, registry } from '@/openapi/registry';

/** What the audit log records changes to (ADM-7). */
export const AUDIT_ENTITIES = ['product_variant', 'order'] as const;

export const AUDIT_ACTIONS = [
  'price.update',
  'stock.update',
  'status.update',
  'refund.create',
  'download.reset',
] as const;

const day = z.iso.date();

export const listAuditLogsQuery = paginationQuery.extend({
  entity: z.enum(AUDIT_ENTITIES).optional(),
  entityId: z.uuid().optional().describe('Changes to this one order or variant'),
  action: z.enum(AUDIT_ACTIONS).optional(),
  actorId: z.uuid().optional().describe('Changes made by this admin'),
  from: day.optional().describe('Made on or after this day, in Jakarta time (YYYY-MM-DD)'),
  to: day.optional().describe('Made on or before this day, in Jakarta time (YYYY-MM-DD)'),
});

export type ListAuditLogsQuery = z.infer<typeof listAuditLogsQuery>;

export const auditLogItem = registry.register(
  'AuditLogItem',
  z.object({
    id: z.uuid(),
    entity: z.string().describe('`product_variant` or `order`'),
    entityId: z.uuid(),
    label: z
      .string()
      .nullable()
      .describe('The order number or variant SKU; null once the order or variant is deleted'),
    action: z
      .string()
      .describe('`price.update`, `stock.update`, `status.update` or `refund.create`'),
    before: z.record(z.string(), z.unknown()).nullable(),
    after: z.record(z.string(), z.unknown()).nullable(),
    actor: z
      .object({ id: z.uuid(), name: z.string().nullable() })
      .nullable()
      .describe('Who made it; null for the system (jobs, payment callbacks)'),
    at: z.iso.datetime(),
  }),
);

export type AuditLogItem = z.infer<typeof auditLogItem>;

registry.registerPath({
  method: 'get',
  path: '/api/v1/admin/audit-logs',
  tags: ['Admin'],
  summary: 'List audit logs',
  description:
    'Every change to a price, stock level or order status, and every refund: who made it, ' +
    'when, and the values before and after (ADM-7). Newest first.',
  security: [{ [bearerAuth.name]: [] }],
  request: { query: listAuditLogsQuery },
  responses: {
    200: pageResponse('A page of recorded changes', auditLogItem),
    ...errorResponses(400, 401, 403),
  },
});
