import type { Schema as SchemaBase, AnySchema } from '../core/schema';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';

type IsPredicate = (...values: unknown[]) => boolean;

/** Config for `.when(fieldOrFields, config)`. `is` is either a predicate called with the watched
 * field value(s) as positional args (`(...values) => boolean`), or a plain value compared with
 * `===` against the single watched field's value. `then` is used when `is` matches; `otherwise`
 * (defaults to the base schema this `.when()` was called on) is used when it doesn't. */
export interface WhenConfig<Base extends AnySchema> {
  is: unknown | IsPredicate;
  then: Base;
  otherwise?: Base;
}

/** Factory producing the `WhenSchema` class. The resulting class reads the watched sibling
 * field(s) off `ctx.parent` (so `.when()` only makes sense on a field inside an `object()` shape)
 * and delegates `_parse` entirely to whichever of `then`/`otherwise`/`base` is selected — this is
 * a runtime-only branch; see `Schema.when()`'s doc for the TS-type caveat. */
export function createWhenSchema(SchemaClass: typeof SchemaBase) {
  return class WhenSchema<Base extends AnySchema> extends (SchemaClass as any) {
    constructor(public base: Base, public readonly fields: string[], public config: WhenConfig<Base>) {
      super();
      (this as any)._hasAsyncFlag =
        base._hasAsync || config.then._hasAsync || (config.otherwise?._hasAsync ?? false);
    }

    // BUG FIX (round-3 stress test): must run `.refine()`/`.superRefine()`/`.check()` chained
    // onto THIS `.when()` wrapper (via the shared `runOwnChecks()` helper, same convention as
    // every other modifier). Previously this method returned the selected branch's `_parse()`
    // result directly, which skipped `this._checks` entirely — any check chained after
    // `.when(...)` was silently never invoked.
    _parse(input: unknown, ctx: ParseContext): ParseResult<Base['_output']> | Promise<ParseResult<Base['_output']>> {
      const parent = (ctx.parent ?? {}) as Record<string, unknown>;
      const watchedValues = this.fields.map((f) => parent[f]);
      const matches =
        typeof this.config.is === 'function'
          ? (this.config.is as IsPredicate)(...watchedValues)
          : watchedValues.length === 1 && watchedValues[0] === this.config.is;
      const target = matches ? this.config.then : (this.config.otherwise ?? this.base);
      const result = target._parse(input, ctx) as ParseResult<Base['_output']> | Promise<ParseResult<Base['_output']>>;
      const applyOwn = (r: ParseResult<Base['_output']>) => (r.status === 'invalid' ? r : (this as any).runOwnChecks(r.value, ctx));
      return result instanceof Promise ? result.then(applyOwn) : applyOwn(result);
    }
  };
}

/**
 * External type of what `.when()` instances look like — decoupled from the factory class's own
 * generics (same convention as `IntersectionSchema<A, B>` in `./intersection`).
 */
export type WhenSchema<Base extends AnySchema> = SchemaBase<Base['_output'], Base['_input']>;
