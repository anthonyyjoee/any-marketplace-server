import { extendZodWithOpenApi, OpenAPIRegistry } from '@asteasolutions/zod-to-openapi';
import type { ResponseConfig } from '@asteasolutions/zod-to-openapi';
import { z } from 'zod';

import { ERROR_CODES } from '@/lib/errors/codes';
import { MAX_PAGE_SIZE } from '@/lib/pagination';

// Adds `.openapi()` to zod schemas; the registry uses it to name components.
extendZodWithOpenApi(z);

/**
 * Every route registers itself here from its module's `<feature>.schemas.ts`; `npm run openapi`
 * turns the registry into `openapi.json`.
 */
export const registry = new OpenAPIRegistry();

/** Routes behind requireAuth or requireAdmin list this under `security`. */
export const bearerAuth = registry.registerComponent('securitySchemes', 'bearerAuth', {
  type: 'http',
  scheme: 'bearer',
  bearerFormat: 'JWT',
  description: 'A Supabase access token.',
});

const errorBody = registry.register(
  'Error',
  z.object({
    error: z.object({
      code: z.enum(ERROR_CODES),
      message: z.string(),
      details: z.unknown().optional(),
    }),
  }),
);

const pageMeta = registry.register(
  'PageMeta',
  z.object({
    page: z.number().int().min(1),
    pageSize: z.number().int().min(1).max(MAX_PAGE_SIZE),
    total: z.number().int().min(0),
    totalPages: z.number().int().min(0),
  }),
);

const ERROR_DESCRIPTIONS = {
  400: 'Input fails validation (`VALIDATION_ERROR`)',
  401: 'Missing or invalid token (`UNAUTHENTICATED`)',
  403: 'Signed in but not allowed (`FORBIDDEN`)',
  404: 'Resource does not exist (`NOT_FOUND`)',
  409: 'Conflicts with the current state',
  413: 'Request body is too large (`PAYLOAD_TOO_LARGE`)',
  415: 'Uploaded file is not an accepted type (`UNSUPPORTED_MEDIA_TYPE`)',
  429: 'Rate limited (`RATE_LIMITED`)',
  502: 'An outside service failed',
} as const;

type ErrorStatus = keyof typeof ERROR_DESCRIPTIONS;

/** A `{ data }` response (see the API contract). */
export function dataResponse(description: string, schema: z.ZodType): ResponseConfig {
  return {
    description,
    content: { 'application/json': { schema: z.object({ data: schema }) } },
  };
}

/** A `{ data, meta }` list page. */
export function pageResponse(description: string, item: z.ZodType): ResponseConfig {
  return {
    description,
    content: { 'application/json': { schema: z.object({ data: z.array(item), meta: pageMeta }) } },
  };
}

/** The error responses a route can return, in the contract's error shape. */
export function errorResponses(...statuses: ErrorStatus[]): Record<number, ResponseConfig> {
  return Object.fromEntries(
    statuses.map((status) => [
      status,
      {
        description: ERROR_DESCRIPTIONS[status],
        content: { 'application/json': { schema: errorBody } },
      },
    ]),
  );
}
