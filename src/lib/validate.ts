import type { Request, RequestHandler } from 'express';
import type { z } from 'zod';

import { AppError } from '@/lib/errors/app-error';

type RequestSchemas = {
  params?: z.ZodType;
  query?: z.ZodType;
  body?: z.ZodType;
};

type Infer<S, Fallback> = S extends z.ZodType ? z.infer<S> : Fallback;

/**
 * A request whose params, query and body have passed `validate(schemas)`. Express types the
 * handler's `req` before validation, so a controller casts to it:
 * `const { query } = req as unknown as ValidatedRequest<typeof schemas>`.
 */
export type ValidatedRequest<S extends RequestSchemas> = Request<
  Infer<S['params'], Record<string, string>>,
  unknown,
  Infer<S['body'], unknown>,
  Infer<S['query'], Record<string, unknown>>
>;

export type ValidationIssue = { path: string; message: string };

const PARTS = ['params', 'query', 'body'] as const;

/**
 * Validates params, query and body with zod and replaces them with the parsed values (defaults
 * applied, strings coerced). Every problem is reported at once as 400 VALIDATION_ERROR.
 */
export function validate(schemas: RequestSchemas): RequestHandler {
  return (req, _res, next) => {
    const issues: ValidationIssue[] = [];

    for (const part of PARTS) {
      const schema = schemas[part];
      if (!schema) continue;
      const result = schema.safeParse(req[part]);
      if (!result.success) {
        for (const issue of result.error.issues) {
          issues.push({ path: [part, ...issue.path].join('.'), message: issue.message });
        }
        continue;
      }
      // Express 5 exposes req.query through a getter, so the parsed value is defined in its place.
      Object.defineProperty(req, part, { value: result.data, writable: true, configurable: true });
    }

    if (issues.length > 0) {
      throw new AppError('VALIDATION_ERROR', 400, 'Request is invalid', issues);
    }
    next();
  };
}
