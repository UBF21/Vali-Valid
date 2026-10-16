import type { Schema as SchemaBase, AnySchema } from '../core/schema';
import { INVALID } from '../core/types';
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
    constructor(public a: A, public b: B) {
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
      const merged = mergeValues(rA.value, rB.value);
      // See post-ship audit fix 1 — IntersectionSchema's own `.refine()`/`.superRefine()` must
      // run against the merged value, not silently no-op.
      return (this as any).runOwnChecks(merged, ctx);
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
