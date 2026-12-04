import { Schema } from '../core/schema';
import type { ParseContext } from '../core/context';
import { isAsyncFunction } from '../core/types';

/** Schema that runs `fn` over the raw input BEFORE it ever reaches `inner`'s type check — e.g.
 * coercing a string to a number, or trimming, prior to validation. Unlike `.transform()` (which
 * runs after a successful parse), `fn` here always runs, even on input that would otherwise fail
 * `inner`'s type check, since `inner` only ever sees `fn`'s output. `fn` may be `async` (e.g.
 * normalizing input via a lookup) — detected via `isAsyncFunction()` (`core/types.ts`) at
 * registration time, same convention as `.refine()`/`.superRefine()` (see `core/schema.ts`). */
export class PreprocessSchema<O> extends Schema<O, unknown> {
  // BUG FIX (round-4 stress test): previously `this.fn(input)` was passed straight into
  // `inner._parse()` without ever checking whether it returned a Promise — an `async fn` (a
  // perfectly reasonable thing to write; `fn`'s declared type, `(input: unknown) => unknown`,
  // accepts a Promise-returning function with no compile-time warning) had its un-awaited Promise
  // object handed to `inner` as if it were the coerced value. For any `inner` type-check, a bare
  // `object` (the Promise instance) almost always fails the type check immediately with a
  // confusing `invalid_type` issue — always, for every input, regardless of what `fn` would have
  // actually resolved to — which is the same "un-awaited user callback" defect family as every
  // other async-detection fix in this codebase (`.refine()`, `.superRefine()`, `.catch()`'s
  // fallback factory), just never actually failing loudly enough during registration to be
  // caught earlier. Detecting the async case up front and awaiting it mirrors that convention.
  private readonly _fnIsAsync: boolean;

  constructor(private fn: (input: unknown) => unknown, public inner: Schema<O, any>) {
    super();
    this._fnIsAsync = isAsyncFunction(fn);
    this._hasAsyncFlag = this._fnIsAsync || inner._hasAsync;
  }
  // See post-ship audit / round-3 stress test fix note above `runOwnChecks()` call — must run
  // `.refine()`/`.superRefine()`/`.check()` chained onto THIS preprocess wrapper.
  _parse(input: unknown, ctx: ParseContext): any {
    const applyOwn = (r: any) => (r.status === 'invalid' ? r : (this as any).runOwnChecks(r.value, ctx));
    const runInner = (preprocessed: unknown) => {
      const result = this.inner._parse(preprocessed, ctx);
      return result instanceof Promise ? result.then(applyOwn) : applyOwn(result);
    };
    const raw = this.fn(input);
    // Awaits `fn`'s result whenever it's actually a Promise — covers both an `async fn` (detected
    // at construction) and a plain sync function that happens to manually return a `Promise`
    // instance, same fallback convention as `superRefine()`'s doc notes.
    return raw instanceof Promise ? raw.then(runInner) : runInner(raw);
  }
}

/**
 * Creates a schema that runs `fn(input)` BEFORE handing the result to `schema` — use to normalize
 * raw input (trim a string, `JSON.parse` a body) ahead of validation. `fn` may be `async`.
 *
 * @example
 * ```ts
 * const trimmed = vv.preprocess((v) => typeof v === 'string' ? v.trim() : v, vv.string().min(1));
 * ```
 */
export function preprocess<O>(fn: (input: unknown) => unknown, schema: Schema<O, any>): PreprocessSchema<O> {
  return new PreprocessSchema(fn, schema);
}
