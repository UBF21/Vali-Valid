import type { Schema as SchemaBase, AnySchema } from '../core/schema';
import { valid, INVALID } from '../core/types';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';

function mergeValues(a: unknown, b: unknown): unknown {
  if (typeof a === 'object' && a !== null && typeof b === 'object' && b !== null) {
    return { ...a, ...b };
  }
  return b;
}

export function createIntersectionSchema(SchemaClass: typeof SchemaBase) {
  return class IntersectionSchema<A extends AnySchema, B extends AnySchema> extends (SchemaClass as any) {
    constructor(private a: A, private b: B) {
      super();
      (this as any)._hasAsyncFlag = a._hasAsync || b._hasAsync;
    }

    _parse(input: unknown, ctx: ParseContext): ParseResult<A['_output'] & B['_output']> {
      const rA = this.a._parse(input, ctx);
      const rB = this.b._parse(input, ctx);
      if (rA instanceof Promise || rB instanceof Promise) {
        throw new Error('[vali-valid] Async member in a sync intersection parse — use parseAsync().');
      }
      if (rA.status === 'invalid' || rB.status === 'invalid') return INVALID as ParseResult<A['_output'] & B['_output']>;
      return valid(mergeValues(rA.value, rB.value)) as ParseResult<A['_output'] & B['_output']>;
    }
  };
}

/**
 * External type of what `intersection(a, b)`/`.and()` instances look like — decoupled from the
 * factory class's own generics (same convention as `ArraySchema<T>` in `./array`).
 */
export type IntersectionSchema<A extends AnySchema, B extends AnySchema> = SchemaBase<
  A['_output'] & B['_output'],
  A['_output'] & B['_output']
>;

/**
 * Standalone factory — re-exported from `core/schema.ts`, which holds the real value-level
 * `IntersectionSchemaClass = createIntersectionSchema(Schema)` built at module scope (the same
 * instance `.and()` uses). Same convention as `union(members)` in `./union`.
 */
export { intersection } from '../core/schema';
