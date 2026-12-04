import { describe, expect, it } from 'vitest';

import { readBearerToken } from './verify-token';

describe('readBearerToken', () => {
  it.each([
    ['Bearer abc.def.ghi', 'abc.def.ghi'],
    ['bearer abc.def.ghi', 'abc.def.ghi'],
  ])('reads the token from %j', (header, token) => {
    expect(readBearerToken(header)).toBe(token);
  });

  it.each([undefined, '', 'Basic dXNlcjpwYXNz', 'Bearer', 'Bearer a b'])(
    'returns null for %j',
    (header) => {
      expect(readBearerToken(header)).toBeNull();
    },
  );
});
