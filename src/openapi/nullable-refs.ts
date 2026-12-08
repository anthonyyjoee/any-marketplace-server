type JsonObject = Record<string, unknown>;

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isReference(value: unknown): value is { $ref: string } {
  return isObject(value) && typeof value.$ref === 'string';
}

/** The part zod-to-openapi adds next to a nullable reference: `{ type: [..., 'null'], ...docs }`. */
function isNullablePart(value: unknown): value is JsonObject & { type: unknown[] } {
  return isObject(value) && Array.isArray(value.type) && value.type.includes('null');
}

/**
 * zod-to-openapi writes a nullable registered schema as `allOf: [{ $ref }, { type: [object, null] }]`.
 * `allOf` needs both to match and the referenced object is never null, so the field could never
 * be null for validators and generated clients. This rewrites each one as
 * `anyOf: [{ $ref }, { type: 'null' }]`, keeping its description.
 */
export function allowNullReferences<T>(node: T): T {
  if (Array.isArray(node)) return node.map((item: unknown) => allowNullReferences(item)) as T;
  if (!isObject(node)) return node;

  const { allOf, ...rest } = Object.fromEntries(
    Object.entries(node).map(([key, value]) => [key, allowNullReferences(value)]),
  );
  if (Array.isArray(allOf) && allOf.length === 2) {
    const [reference, nullable] = allOf as unknown[];
    if (isReference(reference) && isNullablePart(nullable)) {
      const docs = Object.fromEntries(Object.entries(nullable).filter(([key]) => key !== 'type'));
      return { ...rest, ...docs, anyOf: [reference, { type: 'null' }] } as T;
    }
  }
  return (allOf === undefined ? rest : { ...rest, allOf }) as T;
}
