import type { ResponseConfig } from '@asteasolutions/zod-to-openapi';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { dataResponse, errorResponses, pageResponse } from './registry';

function jsonSchema(response: ResponseConfig): z.ZodObject {
  const content = response.content as { 'application/json': { schema: z.ZodObject } };
  return content['application/json'].schema;
}

describe('openapi response helpers', () => {
  it('wraps a schema in { data }', () => {
    const response = dataResponse('A thing', z.object({ id: z.string() }));
    const schema = jsonSchema(response);

    expect(response.description).toBe('A thing');
    expect(Object.keys(schema.shape)).toEqual(['data']);
  });

  it('wraps an item schema in { data, meta }', () => {
    const response = pageResponse('Things', z.object({ id: z.string() }));
    const schema = jsonSchema(response);

    expect(Object.keys(schema.shape)).toEqual(['data', 'meta']);
  });

  it('describes each requested error status', () => {
    const responses = errorResponses(400, 404);

    expect(Object.keys(responses)).toEqual(['400', '404']);
    expect(responses[404]?.description).toContain('NOT_FOUND');
  });
});
