import { describe, expect, it } from 'vitest';

import { allowNullReferences } from './nullable-refs';

const ref = { $ref: '#/components/schemas/LicenseKeyPool' };

describe('allowNullReferences', () => {
  it('lets a nullable reference be null, keeping its description', () => {
    const schema = {
      properties: {
        licenseKeys: {
          allOf: [ref, { type: ['object', 'null'], description: 'Null for other products' }],
        },
      },
    };

    expect(allowNullReferences(schema)).toEqual({
      properties: {
        licenseKeys: { description: 'Null for other products', anyOf: [ref, { type: 'null' }] },
      },
    });
  });

  it('rewrites references inside arrays too', () => {
    expect(allowNullReferences([{ allOf: [ref, { type: ['object', 'null'] }] }])).toEqual([
      { anyOf: [ref, { type: 'null' }] },
    ]);
  });

  it('leaves a reference that only adds a description as it is', () => {
    const schema = { allOf: [ref, { description: 'Both languages' }] };

    expect(allowNullReferences(schema)).toEqual(schema);
  });

  it('leaves other values untouched', () => {
    const schema = { type: ['string', 'null'], enum: ['a', null], maxLength: 3 };

    expect(allowNullReferences(schema)).toEqual(schema);
  });
});
