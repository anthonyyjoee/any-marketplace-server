// k6 script: many buyers check out the last units of one variant at the same moment.
// Run it through `npm run load:checkout` (load/checkout-oversell.ts), which prepares the product,
// starts the API and checks the database afterwards.
import { check, sleep } from 'k6';
import exec from 'k6/execution';
import http from 'k6/http';
import { Counter } from 'k6/metrics';

const API = __ENV.API_URL;
const ORIGIN = __ENV.ORIGIN;
const VARIANT_ID = __ENV.VARIANT_ID;
const STOCK = Number(__ENV.STOCK);
const BUYERS = Number(__ENV.BUYERS);
const SHIPPING = JSON.parse(__ENV.SHIPPING);

const placed = new Counter('orders_placed');
const soldOut = new Counter('orders_refused_sold_out');
const unexpected = new Counter('unexpected_responses');

export const options = {
  scenarios: {
    lastUnits: { executor: 'per-vu-iterations', vus: BUYERS, iterations: 1, maxDuration: '2m' },
  },
  thresholds: {
    // Never more orders than units, and every other buyer told the stock ran out.
    orders_placed: [`count<=${STOCK}`],
    unexpected_responses: ['count==0'],
    'http_req_duration{name:checkout}': ['p(95)<3000'],
  },
};

/** Everyone checks out at this moment, so the requests really race. */
export function setup() {
  return { startAt: Date.now() + 5000 };
}

export default function ({ startAt }) {
  const vu = exec.vu.idInTest;
  const headers = {
    'Content-Type': 'application/json',
    Origin: ORIGIN,
    // One address per buyer, as real buyers would have: the API limits checkouts per address.
    'X-Forwarded-For': `10.0.${Math.floor(vu / 256)}.${vu % 256}`,
  };

  const added = http.post(
    `${API}/api/v1/cart/items?locale=id`,
    JSON.stringify({ variantId: VARIANT_ID, quantity: 1 }),
    { headers, tags: { name: 'add-to-cart' } },
  );
  if (!check(added, { 'added to cart': (r) => r.status === 201 || r.status === 200 })) {
    unexpected.add(1);
    return;
  }

  sleep(Math.max(0, (startAt - Date.now()) / 1000));

  const response = http.post(
    `${API}/api/v1/checkout?locale=id`,
    JSON.stringify({
      contact: { email: `load-${vu}@load.test`, name: 'Load Test', phone: '+6281234567890' },
      shipping: { recipient: 'Load Test', phone: '+6281234567890', line: 'Jl. Uji 1', ...SHIPPING },
      returnUrl: `${ORIGIN}/id/checkout/return`,
    }),
    {
      headers: { ...headers, 'Idempotency-Key': `load-${startAt}-${vu}` },
      tags: { name: 'checkout' },
      responseCallback: http.expectedStatuses(201, 409),
    },
  );

  if (response.status === 201) {
    placed.add(1);
    return;
  }
  const code = response.status === 409 ? response.json('error.code') : null;
  if (code === 'OUT_OF_STOCK' || code === 'CART_NOT_READY') soldOut.add(1);
  else unexpected.add(1);
}
