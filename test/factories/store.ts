import type { StoreProfile } from '@/modules/settings/settings.service';

/** A store profile for unit tests, unlike the brand.ts defaults so tests see which one is used. */
export const STORE_PROFILE: StoreProfile = {
  name: 'Toko Kopi Nusantara',
  email: 'halo@toko.example',
  whatsapp: '+6281111111111',
  address: 'Bandung, Indonesia',
};
