import type { Locale } from '@/lib/localized';

import { toCartResponse } from './cart.mapper';
import { findCart } from './cart.repository';
import type { CartOwner } from './cart.repository';
import type { CartResponse } from './cart.schemas';

/** The owner's cart in one language; empty when they have none yet. */
export async function getCart(owner: CartOwner | null, locale: Locale): Promise<CartResponse> {
  return toCartResponse(owner ? await findCart(owner) : null, locale);
}
