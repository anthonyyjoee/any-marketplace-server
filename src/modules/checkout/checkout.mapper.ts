import type { CartLineRow } from '@/modules/cart/cart.service';
import type { OrderLineDraft } from '@/modules/orders/orders.service';
import type { OptionValues, ProductOption } from '@/modules/products/products.variants';

/** The chosen value of each option in both languages, in the product's option order. */
function optionsSnapshot(variant: CartLineRow['variant']): OrderLineDraft['options'] {
  const options = variant.product.options as ProductOption[];
  const chosen = variant.optionValues as OptionValues;
  return options.flatMap((option) => {
    const value = option.values.find(({ key }) => key === chosen[option.key]);
    return value ? [{ name: option.name, value: value.label }] : [];
  });
}

/** A cart line as the order keeps it, with prices as they are now. */
export function toOrderLine(row: CartLineRow): OrderLineDraft {
  const { variant } = row;
  const { product } = variant;
  return {
    productId: product.id,
    variantId: variant.id,
    type: product.type,
    name: { id: product.nameId, en: product.nameEn },
    options: optionsSnapshot(variant),
    sku: variant.sku,
    price: variant.price,
    weightG: product.type === 'physical' ? variant.weightG : null,
    quantity: row.quantity,
  };
}
