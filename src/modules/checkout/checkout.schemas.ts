import { z } from 'zod';

const text = (maxLength: number) => z.string().trim().min(1).max(maxLength);

/** Indonesian numbers in E.164 (CHK-1): +62, then 8 to 13 digits without the leading 0. */
const phone = z
  .string()
  .trim()
  .regex(/^\+62[1-9]\d{7,12}$/, 'Use +62 and the number without its leading 0')
  .describe('E.164, e.g. +6281234567890');

export const checkoutContact = z
  .object({ email: z.email().max(254), name: text(100), phone })
  .strict()
  .describe('Who the order is for; guests give it at checkout (CHK-1)');

export const checkoutShipping = z
  .object({
    recipient: text(100),
    phone,
    line: text(300).describe('Street, number, RT/RW and other details'),
    destination: z
      .object({
        id: z.number().int().positive(),
        province: text(100),
        city: text(100),
        district: text(100),
        subdistrict: text(100).nullable(),
        postalCode: z.string().regex(/^\d{5}$/),
      })
      .strict()
      .describe('The destination picked from `GET /api/v1/shipping/destinations`'),
    courier: text(20).describe('`courier` of the rate picked from `POST /api/v1/shipping/rates`'),
    service: text(50).describe('`service` of that rate'),
  })
  .strict();

export type CheckoutContact = z.infer<typeof checkoutContact>;
export type CheckoutShipping = z.infer<typeof checkoutShipping>;
