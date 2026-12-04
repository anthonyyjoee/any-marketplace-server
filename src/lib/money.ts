/**
 * Money is whole rupiah. It is stored as `bigint` and becomes a JSON number only at the API edge,
 * which is safe up to Number.MAX_SAFE_INTEGER (about 9 quadrillion rupiah).
 */
export function toApiAmount(amount: bigint): number {
  if (amount > BigInt(Number.MAX_SAFE_INTEGER) || amount < BigInt(Number.MIN_SAFE_INTEGER)) {
    throw new RangeError(`Amount ${amount} is outside the safe integer range`);
  }
  return Number(amount);
}

export function fromApiAmount(amount: number): bigint {
  if (!Number.isSafeInteger(amount)) {
    throw new RangeError(`Amount ${amount} must be a whole number of rupiah`);
  }
  return BigInt(amount);
}
