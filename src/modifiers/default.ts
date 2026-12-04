import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';
import { isAsyncFunction } from '../core/types';
import type { Schema as SchemaBase } from '../core/schema';

/** Factory producing the `DefaultSchema` class — see `Schema.default()`'s doc for the full
 * default-vs-catch semantics. The resulting class substitutes `undefined` input with the resolved
 * default BEFORE calling `inner._parse()`, so the default is validated like any other input. */
export function createDefaultSchema(SchemaClass: typeof SchemaBase) {
  return class DefaultSchema<S extends SchemaBase<any, any>> extends (SchemaClass as any) {
    // round-7 stress test fix (bug #12, same silent-failure shape as bug #11's `when()` `is`):
    // a `defaultValue` factory may itself be `async` — exactly like `.catch()`'s fallback factory
    // (see catch.ts). Previously `(this.defaultValue as () => S['_output'])()`'s return value — an
    // unresolved `Promise`, not the value it resolves to — was handed straight into
    // `inner._parse()` as-is, with zero async awareness, AND `_hasAsyncFlag` never accounted for
    // the factory itself being async (only `inner._hasAsync`). Against a lenient inner schema
    // (e.g. `coerce.string()`, which coerces via `String(input)` and never fails at the coercion
    // step) the un-awaited Promise instance silently coerces to the literal string
    // `"[object Promise]"` and validates SUCCESSFULLY — no thrown error, a plausible-looking but
    // completely wrong value. Detected the same way as every other async callback in this
    // codebase: `isAsyncFunction()` (`core/types.ts`), OR'd into `_hasAsyncFlag` so the sync
    // path refuses upfront instead of silently mis-validating, and awaited before `inner._parse()`
    // ever sees it.
    defaultFnAsync: boolean;

    constructor(public inner: S, public defaultValue: S['_output'] | (() => S['_output'])) {
      super();
      this.defaultFnAsync = typeof defaultValue === 'function' && isAsyncFunction(defaultValue);
      (this as any)._hasAsyncFlag = inner._hasAsync || this.defaultFnAsync;
    }
    // See post-ship audit fix 2 — must run `.refine()`/`.superRefine()`/`.check()` added to THIS
    // wrapper. Checks run against the FINAL resolved value (the substituted default included) —
    // a refine chained after `.default(x)` is reasonably expected to apply to whatever value the
    // schema actually produces, same as every other container schema in this codebase.
    _parse(input: unknown, ctx: ParseContext): ParseResult<any> | Promise<ParseResult<any>> {
      const continueWithResolved = (resolved: unknown): ParseResult<any> | Promise<ParseResult<any>> => {
        const result = this.inner._parse(resolved, ctx);
        const applyOwn = (r: ParseResult<any>) => (r.status === 'invalid' ? r : (this as any).runOwnChecks((r as any).value, ctx));
        return result instanceof Promise ? result.then(applyOwn) : applyOwn(result);
      };
      if (input !== undefined) return continueWithResolved(input);
      if (this.defaultFnAsync) {
        const pending = (this.defaultValue as () => S['_output'])() as unknown as Promise<S['_output']>;
        return pending.then((resolved) => continueWithResolved(resolved));
      }
      const resolved = typeof this.defaultValue === 'function' ? (this.defaultValue as () => S['_output'])() : this.defaultValue;
      return continueWithResolved(resolved);
    }
  };
}

/** Instance type produced by `createDefaultSchema()` — internal plumbing, see `DefaultSchemaType` below for the public-facing type. */
export type DefaultSchema<S extends SchemaBase<any, any>> = InstanceType<ReturnType<typeof createDefaultSchema>>;

/** External type of what default() returns — output stays required, input becomes optional. */
export type DefaultSchemaType<S extends SchemaBase<any, any>> = SchemaBase<S['_output'], S['_input'] | undefined>;
