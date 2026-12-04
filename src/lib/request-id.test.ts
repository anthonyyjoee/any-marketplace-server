import { describe, expect, it } from 'vitest';

import { resolveRequestId } from './request-id';

describe('resolveRequestId', () => {
  it('reuses the incoming id when it is safe', () => {
    expect(resolveRequestId('req-1234abcd')).toBe('req-1234abcd');
  });

  it('creates a new id when the incoming id is missing or unsafe', () => {
    const ids = [undefined, ['a', 'b'], 'short', 'bad id with spaces <script>'].map(
      resolveRequestId,
    );

    for (const id of ids) expect(id).toMatch(/^[0-9a-f-]{36}$/);
  });
});
