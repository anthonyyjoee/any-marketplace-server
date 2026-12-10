import { z } from 'zod';

/** Trimmed text that can't be left empty. */
export const requiredText = (maxLength: number): z.ZodString =>
  z.string().trim().min(1).max(maxLength);

/** Indonesian numbers in E.164 (CHK-1): +62, then 8 to 13 digits without the leading 0. */
export const indonesianPhone = z
  .string()
  .trim()
  .regex(/^\+62[1-9]\d{7,12}$/, 'Use +62 and the number without its leading 0')
  .describe('E.164, e.g. +6281234567890');

/** A destination as `GET /api/v1/shipping/destinations` gives it; rates are calculated to it. */
export const shippingDestination = z
  .object({
    id: z.number().int().positive(),
    province: requiredText(100),
    city: requiredText(100),
    district: requiredText(100),
    subdistrict: requiredText(100).nullable(),
    postalCode: z.string().regex(/^\d{5}$/),
  })
  .strict()
  .describe('The destination picked from `GET /api/v1/shipping/destinations`');

export type ShippingDestination = z.infer<typeof shippingDestination>;
