/**
 * npm run load:checkout: checks under load that checkout never sells more than is in stock
 * (docs/load-test.md). Starts the API in this process (no background jobs) with fake payment,
 * shipping and email providers, so the run creates no invoices and uses no shipping quota; makes
 * a product with STOCK units; lets k6 send BUYERS buyers to check it out at the same moment;
 * then checks the database and deletes what the run made. Uses the database in DATABASE_URL:
 * run it against the local stack, never production.
 */
import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';

process.env.PAYMENT_PROVIDER = 'fake';
process.env.SHIPPING_PROVIDER = 'fake';
process.env.EMAIL_PROVIDER = 'fake';
process.env.LOG_LEVEL ??= 'warn';

const STOCK = Number(process.env.LOAD_STOCK ?? 5);
const BUYERS = Number(process.env.LOAD_BUYERS ?? 50);
const DESTINATION = {
  id: 17544,
  province: 'DKI JAKARTA',
  city: 'JAKARTA SELATAN',
  district: 'KEBAYORAN BARU',
  subdistrict: 'SELONG',
  postalCode: '12110',
};

const { env } = await import('@/config/env');
const { createApp } = await import('@/app');
const { prisma } = await import('@/lib/db');

const suffix = randomUUID().slice(0, 8);
const product = await prisma.product.create({
  data: {
    type: 'physical',
    status: 'active',
    slugId: `load-test-${suffix}`,
    slugEn: `load-test-en-${suffix}`,
    nameId: 'Uji Beban',
    nameEn: 'Load Test',
  },
});
const pool = await prisma.stockPool.create({ data: { productId: product.id, stock: STOCK } });
const variant = await prisma.productVariant.create({
  data: {
    productId: product.id,
    stockPoolId: pool.id,
    sku: `LOAD-${suffix}`,
    price: 50_000n,
    weightG: 250,
  },
});

const startedAt = new Date();
const server = createApp().listen(0);
await new Promise((resolve) => server.once('listening', resolve));
const { port } = server.address() as AddressInfo;
const origin = new URL(env.CORS_ORIGINS[0] as string).origin;

let exitCode: number;
try {
  const quote = await fetch(`http://127.0.0.1:${port}/api/v1/shipping/rates`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      destination: { id: DESTINATION.id, province: DESTINATION.province, city: DESTINATION.city },
      weightG: 250,
    }),
  });
  if (!quote.ok) throw new Error(`Shipping rates failed: ${quote.status} ${await quote.text()}`);
  const rates = (await quote.json()) as { data: { rates: { courier: string; service: string }[] } };
  const rate = rates.data.rates[0];
  if (!rate) throw new Error('No shipping rate to check out with');

  const k6Env = {
    ORIGIN: origin,
    VARIANT_ID: variant.id,
    STOCK: String(STOCK),
    BUYERS: String(BUYERS),
    SHIPPING: JSON.stringify({
      destination: DESTINATION,
      courier: rate.courier,
      service: rate.service,
    }),
  };
  const script = readFileSync(new URL('./checkout-oversell.k6.js', import.meta.url), 'utf8');
  const local = spawnSync('k6', ['version'], { stdio: 'ignore' }).status === 0;
  // k6 from PATH, or its Docker image, which reaches this machine as host.docker.internal.
  const apiUrl = `http://${local ? '127.0.0.1' : 'host.docker.internal'}:${port}`;
  const envFlags = Object.entries({ ...k6Env, API_URL: apiUrl }).flatMap(([k, v]) => [
    '-e',
    `${k}=${v}`,
  ]);
  // Not spawnSync: the API answers k6 from this process, so its event loop must keep running.
  const k6 = spawn(
    local ? 'k6' : 'docker',
    local
      ? ['run', ...envFlags, '-']
      : ['run', '--rm', '-i', 'grafana/k6', 'run', ...envFlags, '-'],
    { stdio: ['pipe', 'inherit', 'inherit'] },
  );
  k6.stdin.end(script);
  const k6Status = await new Promise<number | null>((resolve, reject) => {
    k6.once('error', reject);
    k6.once('close', resolve);
  });

  const orders = await prisma.order.findMany({
    where: { items: { some: { variantId: variant.id } } },
    select: { status: true, items: { select: { quantity: true } } },
  });
  const sold = orders.reduce(
    (sum, order) => sum + order.items.reduce((n, item) => n + item.quantity, 0),
    0,
  );
  const { stock } = await prisma.stockPool.findUniqueOrThrow({ where: { id: pool.id } });
  const result = {
    buyers: BUYERS,
    stock: STOCK,
    orders: orders.length,
    unitsSold: sold,
    stockLeft: stock,
  };
  const oversold = sold > STOCK || stock < 0 || sold + stock !== STOCK;
  console.log(JSON.stringify(result));
  console.log(oversold ? 'OVERSOLD: the stock does not add up' : 'OK: no unit sold twice');
  exitCode = oversold || k6Status !== 0 ? 1 : 0;
} finally {
  server.close();
  const orderIds = (
    await prisma.order.findMany({
      where: { items: { some: { variantId: variant.id } } },
      select: { id: true },
    })
  ).map((order) => order.id);
  await prisma.payment.deleteMany({ where: { orderId: { in: orderIds } } });
  await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
  await prisma.cartItem.deleteMany({ where: { variantId: variant.id } });
  // The buyers' guest carts, emptied by checkout or left with nothing they could buy.
  await prisma.cart.deleteMany({
    where: { userId: null, createdAt: { gte: startedAt }, items: { none: {} } },
  });
  await prisma.product.delete({ where: { id: product.id } });
  await prisma.$disconnect();
}
process.exit(exitCode);
