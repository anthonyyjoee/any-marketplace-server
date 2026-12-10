import type { ErrorRequestHandler, RequestHandler } from 'express';

import { reportError } from '../monitoring';
import { AppError } from './app-error';
import type { ErrorCode } from './codes';

type ErrorBody = { error: { code: ErrorCode; message: string; details?: unknown } };

/** Errors that body-parser attaches a `type` to. */
type BodyParserError = Error & { type: string };

function isBodyParserError(err: unknown): err is BodyParserError {
  return err instanceof Error && typeof (err as Partial<BodyParserError>).type === 'string';
}

function toAppError(err: unknown): AppError | undefined {
  if (err instanceof AppError) return err;
  if (isBodyParserError(err) && err.type === 'entity.parse.failed') {
    return new AppError('VALIDATION_ERROR', 400, 'Request body is not valid JSON', [
      { path: '', message: 'Malformed JSON' },
    ]);
  }
  if (isBodyParserError(err) && err.type === 'entity.too.large') {
    return new AppError('PAYLOAD_TOO_LARGE', 413, 'Request body is too large');
  }
  return undefined;
}

export const notFoundHandler: RequestHandler = (req) => {
  throw new AppError('NOT_FOUND', 404, `Route ${req.method} ${req.path} not found`);
};

/** Sends every error in the shape of the API contract and hides internals of unexpected ones. */
export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  const appError = toAppError(err);

  if (!appError || appError.status >= 500) {
    const route = (req.route as { path?: unknown } | undefined)?.path;
    reportError(err, {
      requestId: typeof req.id === 'string' ? req.id : undefined,
      method: req.method,
      // The matched pattern (`/:number`), so no order number or token reaches the report.
      route: `${req.baseUrl}${typeof route === 'string' ? route : ''}`,
    });
  }

  if (!appError) {
    req.log.error({ err }, 'unexpected error');
    const body: ErrorBody = { error: { code: 'INTERNAL_ERROR', message: 'Something went wrong' } };
    res.status(500).json(body);
    return;
  }

  const { code, message, details } = appError;
  const body: ErrorBody = { error: { code, message, ...(details !== undefined && { details }) } };
  res.status(appError.status).json(body);
};
