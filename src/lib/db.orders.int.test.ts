import { randomUUID } from 'node:crypto';

import { afterAll, describe, expect, it } from 'vitest';

import { createPhysicalProduct, deleteTestCatalog } from '@test/factories/catalog';
import { createOrder, deleteTestOrders } from '@test/factories/orders';

import { prisma } from './db';

afterAll(async () => {
  await deleteTestOrders();
  await prisma.cart.deleteMany({ where: { guestTokenHash: { startsWith: 'test-' } } });
  await deleteTestCatalog();
  await prisma.$disconnect();
});

async function orderLine() {
  const product = await createPhysicalProduct();
  const variant = product.variants[0];
  if (!variant) throw new Error('factory product has no variant');
  return { productId: product.id, variantId: variant.id, price: variant.price };
}

describe('cart and order constraints', () => {
  it('needs exactly one cart owner', async () => {
    await expect(prisma.cart.create({ data: {} })).rejects.toThrow(/carts_owner_check/);
  });

  it('rejects a cart line with no quantity', async () => {
    const line = await orderLine();
    const cart = await prisma.cart.create({ data: { guestTokenHash: `test-${randomUUID()}` } });

    await expect(
      prisma.cartItem.create({ data: { cartId: cart.id, variantId: line.variantId, quantity: 0 } }),
    ).rejects.toThrow(/cart_items_quantity_check/);
  });

  it('rejects an order whose total is not subtotal plus shipping', async () => {
    const line = await orderLine();

    await expect(createOrder([line], { total: 1n })).rejects.toThrow(/orders_amounts_check/);
  });

  it('keeps order lines when the product is deleted later', async () => {
    const line = await orderLine();
    const order = await createOrder([line]);

    await prisma.product.delete({ where: { id: line.productId } });

    const [item] = await prisma.orderItem.findMany({ where: { orderId: order.id } });
    expect(item).toMatchObject({ productId: null, variantId: null, priceSnapshot: line.price });
  });

  it('never frees a sold license key by deleting its order', async () => {
    const line = await orderLine();
    const order = await createOrder([line]);
    await prisma.licenseKey.create({
      data: {
        productId: line.productId,
        keyEncrypted: 'encrypted',
        keyHash: randomUUID(),
        orderItemId: order.items[0]?.id ?? null,
      },
    });

    await expect(prisma.order.delete({ where: { id: order.id } })).rejects.toThrow();
  });
});
