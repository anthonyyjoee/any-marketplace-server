import express from 'express';
import { pinoHttp } from 'pino-http';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { errorHandler } from '@/lib/errors/error-handler';
import { logger } from '@/lib/logger';
import { paginationQuery } from '@/lib/pagination';

import { validate } from './validate';
import type { ValidatedRequest, ValidationIssue } from './validate';

const schemas = {
  params: z.object({ id: z.uuid() }),
  query: paginationQuery,
  body: z.object({ name: z.string().min(1), weightGrams: z.number().int().positive() }),
};

const app = express();
app.use(pinoHttp({ logger }));
app.use(express.json());
app.post('/items/:id', validate(schemas), (req, res) => {
  const { params, query, body } = req as unknown as ValidatedRequest<typeof schemas>;
  res.json({ params, query, body });
});
app.use(errorHandler);

const ID = '7c9e6679-7425-40de-944b-e07fc1f90ae7';

describe('validate', () => {
  it('passes parsed values with defaults to the handler', async () => {
    const response = await request(app)
      .post(`/items/${ID}?page=2`)
      .send({ name: 'Kopi', weightGrams: 250 });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      params: { id: ID },
      query: { page: 2, pageSize: 20 },
      body: { name: 'Kopi', weightGrams: 250 },
    });
  });

  it('reports every invalid part as one VALIDATION_ERROR', async () => {
    const response = await request(app)
      .post('/items/not-a-uuid?pageSize=500')
      .send({ name: '', weightGrams: 1.5 });

    const body = response.body as { error: { code: string; details: ValidationIssue[] } };
    expect(response.status).toBe(400);
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(body.error.details.map((issue) => issue.path)).toEqual([
      'params.id',
      'query.pageSize',
      'body.name',
      'body.weightGrams',
    ]);
  });
});
