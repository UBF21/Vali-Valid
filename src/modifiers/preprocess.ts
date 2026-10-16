import { Schema } from '../core/schema';
import type { ParseContext } from '../core/context';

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
