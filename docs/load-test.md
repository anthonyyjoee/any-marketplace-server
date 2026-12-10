# Load test: checkout never oversells

The question: when many buyers check out the last units of a product at the same moment, does
the store ever sell more than it has? Checkout takes stock with a conditional update inside its
transaction (`stock >= quantity`), so it shouldn't; the integration test
`checkout.concurrency.int.test.ts` races the service directly, and this test races the whole
HTTP API.

## How it runs

`npm run load:checkout` ([load/checkout-oversell.ts](../load/checkout-oversell.ts)):

1. Starts the API in the same process, without background jobs, with the fake payment,
   shipping and email providers: no Xendit invoices, no RajaOngkir quota, no emails.
2. Creates a product with `LOAD_STOCK` units (default 5).
3. Runs [k6](https://k6.io) ([load/checkout-oversell.k6.js](../load/checkout-oversell.k6.js)),
   from `PATH` or its Docker image: `LOAD_BUYERS` virtual buyers (default 50), each from its
   own address (the API limits checkouts per address), add one unit to a guest cart, wait for a
   common start time, then all check out at once.
4. Checks the database: units in orders plus units left must equal the starting stock, and
   stock must not go below zero. k6 also fails the run if more orders were placed than units,
   or if any buyer got an answer other than an order or `OUT_OF_STOCK`/`CART_NOT_READY`.
5. Deletes the product, the orders and the carts the run made.

It uses the database in `DATABASE_URL`. Run it against the local stack (`npm run db:start`),
never a deployed one.

```sh
npm run load:checkout                                  # 50 buyers, 5 units
LOAD_BUYERS=200 LOAD_STOCK=1 npm run load:checkout     # 200 buyers, the last unit
```

## Results

Run on 2026-12-10: Apple M4, the local Supabase stack in Docker (Postgres 17), Node 24, k6 2.4.0
in Docker. Latencies are for this machine and the fake providers, not production; what matters
is the count.

| Buyers | Units | Orders placed | Refused, sold out | Other answers | Units left | Checkout p95 |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 50 | 5 | 5 | 45 | 0 | 0 | 174 ms |
| 200 | 1 | 1 | 199 | 0 | 0 | 306 ms |
| 200 | 20 | 20 | 180 | 0 | 0 | 348 ms |

No run sold a unit twice, and no request failed (0 of 100, 400 and 400 requests).
