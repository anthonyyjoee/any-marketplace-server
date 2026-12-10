import { describe, expect, it } from 'vitest';

import { ORDER_STATUSES } from './orders.constants';
import { adminNextStatuses, canMoveOrder, canShipOrder, ORDER_TRANSITIONS } from './orders.status';

describe('canMoveOrder', () => {
  it.each([
    ['pending_payment', 'paid'],
    ['pending_payment', 'cancelled'],
    ['paid', 'processing'],
    ['paid', 'completed'],
    ['paid', 'shipped'],
    ['processing', 'shipped'],
    ['shipped', 'delivered'],
    ['delivered', 'completed'],
    ['completed', 'refunded'],
  ] as const)('lets an order go from %s to %s', (from, to) => {
    expect(canMoveOrder(from, to)).toBe(true);
  });

  it.each([
    ['pending_payment', 'shipped'],
    ['paid', 'pending_payment'],
    ['paid', 'cancelled'],
    ['shipped', 'processing'],
    ['cancelled', 'paid'],
    ['refunded', 'paid'],
  ] as const)('refuses %s to %s', (from, to) => {
    expect(canMoveOrder(from, to)).toBe(false);
  });

  it('covers every status, and never moves an order to the status it has', () => {
    expect(Object.keys(ORDER_TRANSITIONS).sort()).toEqual([...ORDER_STATUSES].sort());
    for (const status of ORDER_STATUSES) expect(canMoveOrder(status, status)).toBe(false);
  });
});

describe('adminNextStatuses', () => {
  it.each([
    ['paid', true, ['processing']],
    ['paid', false, ['processing', 'completed']],
    ['processing', true, []],
    ['shipped', true, ['delivered', 'completed']],
    ['delivered', true, ['completed']],
    ['pending_payment', true, []],
    ['refunded', false, []],
  ] as const)('offers %s orders (something to ship: %s) %j', (from, hasSomethingToShip, next) => {
    expect(adminNextStatuses(from, hasSomethingToShip)).toEqual(next);
  });
});

describe('canShipOrder', () => {
  it.each([
    ['paid', true, true],
    ['processing', true, true],
    ['paid', false, false],
    ['pending_payment', true, false],
    ['shipped', true, false],
    ['refunded', true, false],
  ] as const)('ships a %s order (something to ship: %s): %s', (status, hasSomethingToShip, can) => {
    expect(canShipOrder(status, hasSomethingToShip)).toBe(can);
  });
});
