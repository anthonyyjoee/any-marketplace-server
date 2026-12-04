import { describe, expect, it } from 'vitest';

import { paginationQuery, toPageMeta, toSkipTake } from './pagination';

describe('paginationQuery', () => {
  it('defaults to the first page of 20', () => {
    expect(paginationQuery.parse({})).toEqual({ page: 1, pageSize: 20 });
  });

  it('rejects a page size above 100', () => {
    expect(paginationQuery.safeParse({ pageSize: '101' }).success).toBe(false);
  });
});

describe('toSkipTake', () => {
  it('skips the rows of earlier pages', () => {
    expect(toSkipTake({ page: 3, pageSize: 20 })).toEqual({ skip: 40, take: 20 });
  });
});

describe('toPageMeta', () => {
  it('rounds the page count up', () => {
    expect(toPageMeta({ page: 1, pageSize: 20 }, 134)).toEqual({
      page: 1,
      pageSize: 20,
      total: 134,
      totalPages: 7,
    });
  });
});
