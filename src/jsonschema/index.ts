import type { AnySchema } from '../core/schema';
import { convertCore } from './convert';

/** Converts a schema to a JSON Schema Draft-07 document. See `./convert.ts`'s `convertCore()` doc
 * for the full list of deliberate scope cuts (each flagged via `x-vali-valid` on its fragment,
 * never silently guessed). */
export function toJSONSchema<S extends AnySchema>(schema: S): Record<string, unknown> {
  const fragment = convertCore(schema, { dialect: 'draft-7', seen: new Set() });
  return { $schema: 'http://json-schema.org/draft-07/schema#', ...fragment };
}

/** Converts a schema to an OpenAPI 3.0-style Schema Object — same mapping as `toJSONSchema()`
 * except nullability is expressed as a `nullable: true` flag instead of a `type` array (OpenAPI
 * 3.0 doesn't support draft-07's array-of-types `type`), and `discriminatedUnion()` adds OpenAPI's
 * `discriminator` keyword alongside `oneOf`. */
export function toOpenAPI<S extends AnySchema>(schema: S): Record<string, unknown> {
  return convertCore(schema, { dialect: 'openapi-3', seen: new Set() });
}
