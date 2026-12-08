import { describe, expect, it } from 'vitest';

import { buildOpenApiDocument } from './document';

describe('buildOpenApiDocument', () => {
  it('includes the routes registered by every module', async () => {
    const document = await buildOpenApiDocument();

    expect(document.openapi).toBe('3.1.0');
    expect(document.paths?.['/health']?.get?.summary).toBe('Check that the API is up');
  });

  it('has the shared error and page components', async () => {
    const document = await buildOpenApiDocument();

    expect(Object.keys(document.components?.schemas ?? {})).toEqual(
      expect.arrayContaining(['Error', 'PageMeta']),
    );
  });

  it('lets nullable references be null', async () => {
    const document = await buildOpenApiDocument();
    const licenseKeys = document.components?.schemas?.AdminProduct;

    expect(licenseKeys).toMatchObject({
      properties: {
        licenseKeys: {
          anyOf: [{ $ref: '#/components/schemas/LicenseKeyPool' }, { type: 'null' }],
        },
      },
    });
    expect(JSON.stringify(document)).not.toMatch(/"allOf":\[[^\]]*"null"/);
  });
});
