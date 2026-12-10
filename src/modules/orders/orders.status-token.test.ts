import { describe, expect, it } from 'vitest';

import { signValue } from '@/lib/encryption';

import { orderStatusToken, readOrderStatusToken } from './orders.status-token';

describe('orderStatusToken', () => {
  it('reads back the order number it was made for', () => {
    expect(readOrderStatusToken(orderStatusToken('INV-20261210-0001'))).toBe('INV-20261210-0001');
  });

  it('refuses a changed token or one signed for something else', () => {
    const token = orderStatusToken('INV-20261210-0001');

    expect(readOrderStatusToken(token.replace('0001', '0002'))).toBeNull();
    expect(readOrderStatusToken(signValue('INV-20261210-0001'))).toBeNull();
    expect(readOrderStatusToken('nonsense')).toBeNull();
  });
});
