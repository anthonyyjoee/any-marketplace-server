import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, sep } from 'node:path';

import type { NextFunction, Request, RequestHandler, Response } from 'express';
import multer, { MulterError } from 'multer';

import { AppError } from '@/lib/errors/app-error';

/** An uploaded file, saved to a temporary file that is deleted once the response is sent. */
export type ReceivedFile = {
  path: string;
  /** The name on the uploader's computer, without any folder. */
  originalName: string;
  size: number;
  mimeType: string;
};

/** Where multer saves uploads (it names each file itself, at random). */
const UPLOAD_DIR = resolve(tmpdir());

const MAX_FIELDS = 10;
const MAX_FIELD_BYTES = 1024;
const MAX_FILENAME_LENGTH = 255;

/** Drops folders and control characters from an uploaded file's name. */
export function cleanFilename(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? '';
  // eslint-disable-next-line no-control-regex
  const clean = base.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  return clean.slice(0, MAX_FILENAME_LENGTH) || 'file';
}

/**
 * The upload's path, checked to be inside the temporary folder. multer chooses the name, but the
 * file is read and deleted from this path, so it is never trusted blindly.
 */
export function tempFilePath(path: string): string {
  const resolved = resolve(path);
  if (!resolved.startsWith(UPLOAD_DIR + sep)) {
    throw new Error('Uploaded file is outside the temporary folder');
  }
  return resolved;
}

function toAppError(error: unknown): unknown {
  if (!(error instanceof MulterError)) return error;
  if (error.code === 'LIMIT_FILE_SIZE') {
    return new AppError('PAYLOAD_TOO_LARGE', 413, 'File is too large');
  }
  return new AppError('VALIDATION_ERROR', 400, 'Send one file in the `file` field', [
    { path: 'body.file', message: error.message },
  ]);
}

/**
 * Receives one multipart file in `field` (up to `maxBytes`) into a temporary file, so large
 * uploads don't sit in memory. Other form fields land in `req.body` for `validate()`.
 */
export function receiveFile(field: string, maxBytes: number): RequestHandler {
  const parse = multer({
    dest: UPLOAD_DIR,
    // File names are UTF-8 (busboy's default is Latin-1, which garbles "Resep Kopi – Edisi 2.pdf").
    defParamCharset: 'utf8',
    limits: { fileSize: maxBytes, files: 1, fields: MAX_FIELDS, fieldSize: MAX_FIELD_BYTES },
  }).single(field);

  return (req: Request, res: Response, next: NextFunction) => {
    parse(req, res, (error: unknown) => {
      if (req.file) {
        const path = tempFilePath(req.file.path);
        res.on('close', () => void rm(path, { force: true }));
      }
      if (error) return next(toAppError(error));
      if (!req.file) {
        return next(
          new AppError('VALIDATION_ERROR', 400, 'A file is required', [
            { path: 'body.file', message: 'Required' },
          ]),
        );
      }
      next();
    });
  };
}

/** The file receiveFile accepted; for handlers that run after it. */
export function receivedFile(req: Request): ReceivedFile {
  if (!req.file) throw new AppError('VALIDATION_ERROR', 400, 'A file is required');
  return {
    path: tempFilePath(req.file.path),
    originalName: cleanFilename(req.file.originalname),
    size: req.file.size,
    mimeType: req.file.mimetype || 'application/octet-stream',
  };
}
