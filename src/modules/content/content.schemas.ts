import { z } from 'zod';

import { localeQuery } from '@/lib/localized';
import { bearerAuth, dataResponse, errorResponses, registry } from '@/openapi/registry';

import {
  CONTENT_KEYS,
  MAX_FAQ_ITEMS,
  MAX_FEATURED_PRODUCTS,
  MAX_TESTIMONIALS,
  MAX_VALUE_POINTS,
} from './content.constants';

// ── Inputs ──────────────────────────────────────────────────────────────────────────────────────

const text = (maxLength: number) => z.string().trim().min(1).max(maxLength);
/** Text the admin may leave empty. */
const optionalText = (maxLength: number) => z.string().trim().max(maxLength);

// A backslash counts as a slash in browsers, so `/\evil.example` would leave the site.
const SITE_PATH = /^\/(?![/\\])[^\s\\]*$/;
const httpsUrl = z.url({ protocol: /^https$/ });

const link = z
  .string()
  .trim()
  .max(500)
  .refine(
    (href) => SITE_PATH.test(href) || httpsUrl.safeParse(href).success,
    'Use a path on this site, such as /products, or an https:// URL',
  )
  .describe('A path on this site without the language (`/products`), or an https URL');

const contentImage = z
  .object({
    url: z.url().max(500).describe('Base URL of an uploaded image, as the upload returned it'),
    alt: optionalText(200).describe('Empty when the image is only decoration'),
  })
  .strict();

const unique = (ids: string[]) => new Set(ids).size === ids.length;

export const landingContent = registry.register(
  'LandingContent',
  z
    .object({
      hero: z
        .object({
          title: text(120),
          subtitle: optionalText(300),
          cta: z
            .object({ label: text(40), href: link })
            .strict()
            .nullable(),
          image: contentImage.nullable(),
        })
        .strict(),
      values: z
        .array(z.object({ title: text(80), text: text(300) }).strict())
        .max(MAX_VALUE_POINTS)
        .describe('Short reasons to buy here'),
      featuredProductIds: z
        .array(z.uuid())
        .max(MAX_FEATURED_PRODUCTS)
        .refine(unique, 'List each product once')
        .describe('In display order; the product list leaves out any that is not on sale'),
      testimonials: z
        .array(z.object({ quote: text(500), author: text(80), role: optionalText(80) }).strict())
        .max(MAX_TESTIMONIALS),
      faq: z
        .array(z.object({ question: text(200), answer: text(800) }).strict())
        .max(MAX_FAQ_ITEMS),
    })
    .strict()
    .describe('The landing page in one language'),
);

export type LandingContent = z.infer<typeof landingContent>;

export const contentKeyParams = z.object({ key: z.enum(CONTENT_KEYS) });
export const publicContentQuery = localeQuery;

export const saveContentBody = z.object({ id: landingContent, en: landingContent }).strict();

export type SaveContentInput = z.infer<typeof saveContentBody>;

// ── Responses ───────────────────────────────────────────────────────────────────────────────────

export const adminContentResponse = registry.register(
  'AdminContent',
  z
    .object({ id: landingContent.nullable(), en: landingContent.nullable() })
    .describe('The content in each language; null until it is first saved'),
);

export type AdminContentResponse = z.infer<typeof adminContentResponse>;

// ── Paths ───────────────────────────────────────────────────────────────────────────────────────

registry.registerPath({
  method: 'get',
  path: '/api/v1/content/{key}',
  tags: ['Content'],
  summary: 'Get page content',
  description: 'The page’s sections in one language. Not found until the admin first saves them.',
  request: { params: contentKeyParams, query: publicContentQuery },
  responses: {
    200: dataResponse('The content', landingContent),
    ...errorResponses(400, 404),
  },
});

const security = [{ [bearerAuth.name]: [] }];
const adminPath = '/api/v1/admin/content/{key}';

registry.registerPath({
  method: 'get',
  path: adminPath,
  tags: ['Admin'],
  summary: 'Get page content in both languages',
  security,
  request: { params: contentKeyParams },
  responses: {
    200: dataResponse('The content', adminContentResponse),
    ...errorResponses(400, 401, 403),
  },
});

registry.registerPath({
  method: 'put',
  path: adminPath,
  tags: ['Admin'],
  summary: 'Save page content',
  description:
    'Replaces both languages at once. Images must be uploads (`POST /api/v1/admin/uploads`).',
  security,
  request: {
    params: contentKeyParams,
    body: { content: { 'application/json': { schema: saveContentBody } } },
  },
  responses: {
    200: dataResponse('The saved content', adminContentResponse),
    ...errorResponses(400, 401, 403),
  },
});
