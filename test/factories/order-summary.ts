import type { OrderSummary } from '@/modules/orders/orders.summary';

/** A paid guest order for two bags of coffee and an e-book, shipped to Jakarta. */
export function buildOrderSummary(overrides: Partial<OrderSummary> = {}): OrderSummary {
  return {
    id: '0b6f7a52-6a6e-4f39-9b1f-0b2f8c1d2e3f',
    number: 'INV-20261210-0001',
    status: 'paid',
    locale: 'id',
    userId: null,
    email: 'budi@example.com',
    name: 'Budi',
    phone: '+6281234567890',
    subtotal: 260_000n,
    shippingCost: 20_000n,
    total: 280_000n,
    shippingAddress: {
      recipient: 'Budi',
      phone: '+6281234567890',
      line: 'Jl. Senopati 10',
      province: 'DKI JAKARTA',
      city: 'JAKARTA SELATAN',
      district: 'KEBAYORAN BARU',
      subdistrict: 'SELONG',
      postalCode: '12110',
      rajaongkirDestinationId: 17544,
    },
    courier: 'jne',
    courierService: 'REG',
    trackingNo: null,
    createdAt: new Date('2026-12-10T03:00:00Z'),
    paidAt: new Date('2026-12-10T03:10:00Z'),
    shippedAt: null,
    completedAt: null,
    cancelledAt: null,
    items: [
      {
        id: 'item-1',
        type: 'physical',
        name: { id: 'Kopi Gayo', en: 'Gayo Coffee' },
        options: [{ name: { id: 'Ukuran', en: 'Size' }, value: { id: '250 g', en: '250 g' } }],
        sku: 'KOPI-250',
        price: 55_000n,
        quantity: 2,
      },
      {
        id: 'item-2',
        type: 'digital',
        name: { id: 'E-book Resep', en: 'Recipe E-book' },
        options: [],
        sku: 'EBOOK',
        price: 150_000n,
        quantity: 1,
      },
    ],
    payment: {
      checkoutUrl: 'https://checkout-staging.xendit.co/web/inv-1',
      expiresAt: new Date('2026-12-10T03:30:00Z'),
      method: 'QRIS',
    },
    ...overrides,
  };
}
