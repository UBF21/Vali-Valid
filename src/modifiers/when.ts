import type { Schema as SchemaBase, AnySchema } from '../core/schema';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';
import { isAsyncFunction } from '../core/types';

type IsPredicate = (...values: unknown[]) => boolean;
/** Async form of `IsPredicate` — e.g. `async (...values) => { ...await something...; return bool; }`.
 * Detected the same way as every other async callback in this codebase: `fn.constructor.name ===
 * 'AsyncFunction'` (see `Schema.refine()`/`.superRefine()`). */
type AsyncIsPredicate = (...values: unknown[]) => Promise<boolean>;

/** Config for `.when(fieldOrFields, config)`. `is` is either a predicate called with the watched
 * field value(s) as positional args (`(...values) => boolean`, or `async (...values) => boolean`),
 * or a plain value compared with `===` against the single watched field's value. `then` is used
 * when `is` matches; `otherwise` (defaults to the base schema this `.when()` was called on) is
 * used when it doesn't. */
export interface WhenConfig<Base extends AnySchema> {
  is: unknown | IsPredicate | AsyncIsPredicate;
  then: Base;
  otherwise?: Base;
}

/** Factory producing the `WhenSchema` class. The resulting class reads the watched sibling
 * field(s) off `ctx.parent` (so `.when()` only makes sense on a field inside an `object()` shape)
 * and delegates `_parse` entirely to whichever of `then`/`otherwise`/`base` is selected — this is
 * a runtime-only branch; see `Schema.when()`'s doc for the TS-type caveat. */
export function createWhenSchema(SchemaClass: typeof SchemaBase) {
  return class WhenSchema<Base extends AnySchema> extends (SchemaClass as any) {
    // Round-6 stress test bug fix (bug #11): `config.is`, when it's a function, was always
    // invoked and its return value treated as the final boolean verdict with zero async
    // awareness. If a caller passed an `async (...) => boolean` predicate (the type above
    // only forbids this at compile time — nothing stops a JS caller, or a TS caller reaching
    // for `as any`, from doing it at runtime), `this.config.is(...)` returns a `Promise`, which
    // is always truthy — so `matches` was always `true`, silently selecting `then` regardless
    // of what the predicate would have actually resolved to. Unlike every other async-flag gap
    // found in prior rounds (which fails LOUDLY via "Async result from a sync parse"), this one
    // produced a wrong-but-valid-looking result with no error at all — the worst variant of the
    // bug family. Root-cause fix: detect an async `is` the same way `.refine()`/`.superRefine()`
    // detect async callbacks (`isAsyncFunction()`, `core/types.ts`), fold it into
    // `_hasAsyncFlag`, and await its result before deciding which branch to take.
    // Public (not private) — rollup-plugin-dts inlines this class as an anonymous class
    // expression when bundling multiple entries, and TS4094 forbids private/protected members
    // on class expressions; same root cause as `_checks`/`_metaInfo` in `core/schema.ts`.
    isPredicateAsync: boolean;

    constructor(public base: Base, public readonly fields: string[], public config: WhenConfig<Base>) {
      super();
      this.isPredicateAsync = typeof config.is === 'function' && isAsyncFunction(config.is);
      (this as any)._hasAsyncFlag =
        this.isPredicateAsync || base._hasAsync || config.then._hasAsync || (config.otherwise?._hasAsync ?? false);
      (this as any)._isWhenFlag = true;
    }

    // Overrides the base `Schema._dependsOn` getter — adds `this.fields` (the watched sibling(s)
    // `.when()` itself reads via `ctx.parent`) on top of whatever `super._dependsOn` already
    // contributes from any `.superRefine({ watches })` chained directly onto this `.when()`.
    get _dependsOn(): string[] {
      return [...this.fields, ...super._dependsOn];
    }

    // BUG FIX (round-3 stress test): must run `.refine()`/`.superRefine()`/`.check()` chained
    // onto THIS `.when()` wrapper (via the shared `runOwnChecks()` helper, same convention as
    // every other modifier). Previously this method returned the selected branch's `_parse()`
    // result directly, which skipped `this._checks` entirely — any check chained after
    // `.when(...)` was silently never invoked.
    _parse(input: unknown, ctx: ParseContext): ParseResult<Base['_output']> | Promise<ParseResult<Base['_output']>> {
      const parent = (ctx.parent ?? {}) as Record<string, unknown>;
      const watchedValues = this.fields.map((f) => parent[f]);
      if (this.isPredicateAsync) {
        const matchesPromise = (this.config.is as AsyncIsPredicate)(...watchedValues);
        return matchesPromise.then((matches) => this.continueFromMatch(matches, input, ctx));
      }
      const matches =
        typeof this.config.is === 'function'
          ? (this.config.is as IsPredicate)(...watchedValues)
          : watchedValues.length === 1 && watchedValues[0] === this.config.is;
      return this.continueFromMatch(matches, input, ctx);
    }

    continueFromMatch(
      matches: boolean,
      input: unknown,
      ctx: ParseContext,
    ): ParseResult<Base['_output']> | Promise<ParseResult<Base['_output']>> {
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
