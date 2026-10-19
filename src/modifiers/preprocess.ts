import { Schema } from '../core/schema';
import type { ParseContext } from '../core/context';

/** Schema that runs `fn` over the raw input BEFORE it ever reaches `inner`'s type check — e.g.
 * coercing a string to a number, or trimming, prior to validation. Unlike `.transform()` (which
 * runs after a successful parse), `fn` here always runs, even on input that would otherwise fail
 * `inner`'s type check, since `inner` only ever sees `fn`'s output. */
export class PreprocessSchema<O> extends Schema<O, unknown> {
  constructor(private fn: (input: unknown) => unknown, private inner: Schema<O, any>) {
    super();
    this._hasAsyncFlag = inner._hasAsync;
  }
  // BUG FIX (round-3 stress test): must run `.refine()`/`.superRefine()`/`.check()` chained
  // onto THIS preprocess wrapper (via the shared `runOwnChecks()` helper, same convention as
  // every other modifier). Previously this method returned `inner._parse()`'s result directly,
  // which skipped `this._checks` entirely — any check chained after `.preprocess(...)` was
  // silently never invoked.
  _parse(input: unknown, ctx: ParseContext): any {
    const result = this.inner._parse(this.fn(input), ctx);
    const applyOwn = (r: any) => (r.status === 'invalid' ? r : (this as any).runOwnChecks(r.value, ctx));
    return result instanceof Promise ? result.then(applyOwn) : applyOwn(result);
  }
}

export function preprocess<O>(fn: (input: unknown) => unknown, schema: Schema<O, any>): PreprocessSchema<O> {
  return new PreprocessSchema(fn, schema);
}
