import { z } from 'zod';

/** Every RajaOngkir (Komerce) response: `meta` says what happened, `data` holds the result. */
export const responseSchema = z.object({
  meta: z.object({ message: z.string(), code: z.number(), status: z.string() }),
  data: z.unknown(),
});

export const destinationSchema = z.object({
  id: z.number().int(),
  label: z.string(),
  province_name: z.string(),
  city_name: z.string(),
  district_name: z.string(),
  subdistrict_name: z.string(),
  zip_code: z.string(),
});

export const rateSchema = z.object({
  name: z.string(),
  code: z.string(),
  service: z.string(),
  description: z.string(),
  cost: z.number().int().nonnegative(),
  etd: z.string(),
});
