import { ORDER_NUMBER_PREFIX, ORDER_SEQUENCE_DIGITS, STORE_TIME_ZONE } from './orders.constants';

const dateFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: STORE_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** The day's prefix of order numbers in the store's time zone, e.g. `INV-20261210-`. */
export function orderNumberPrefix(now: Date): string {
  return `${ORDER_NUMBER_PREFIX}-${dateFormat.format(now).replaceAll('-', '')}-`;
}

/** The number after the day's last one (`last` null for the day's first order). */
export function nextOrderNumber(prefix: string, last: string | null): string {
  const sequence = last === null ? 1 : Number(last.slice(prefix.length)) + 1;
  return `${prefix}${String(sequence).padStart(ORDER_SEQUENCE_DIGITS, '0')}`;
}
