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
  _parse(input: unknown, ctx: ParseContext): any {
    return this.inner._parse(this.fn(input), ctx);
  }
}

export function preprocess<O>(fn: (input: unknown) => unknown, schema: Schema<O, any>): PreprocessSchema<O> {
  return new PreprocessSchema(fn, schema);
}
