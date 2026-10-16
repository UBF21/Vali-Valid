import { valid, INVALID, ABORT } from '../core/types';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';
import type { Schema as SchemaBase } from '../core/schema';

export type TransformFn<I, O> = (value: I, ctx: ParseContext) => O | typeof ABORT | Promise<O | typeof ABORT>;

export function createTransformSchema(SchemaClass: typeof SchemaBase) {
  return class TransformSchema<S extends SchemaBase<any, any>, O> extends (SchemaClass as any) {
    constructor(private inner: S, private fn: TransformFn<S['_output'], O>) {
      super();
      (this as any)._hasAsyncFlag = inner._hasAsync;
    }
    _parse(input: unknown, ctx: ParseContext): ParseResult<O> | Promise<ParseResult<O>> {
      const innerResult = this.inner._parse(input, ctx);
      if (innerResult instanceof Promise) {
        return innerResult.then((r: ParseResult<S['_output']>) => this._applyTransform(r, ctx));
      }
      return this._applyTransform(innerResult, ctx);
    }
    private _applyTransform(innerResult: ParseResult<S['_output']>, ctx: ParseContext): ParseResult<O> | Promise<ParseResult<O>> {
      if (innerResult.status === 'invalid') return INVALID;
      const out = this.fn(innerResult.value, ctx);
      if (out instanceof Promise) {
        (this as any)._hasAsyncFlag = true;
        return out.then((resolved) => (resolved === ABORT ? INVALID : valid(resolved as O)));
      }
      return out === ABORT ? INVALID : valid(out as O);
    }
  };
}

export type TransformSchema<S extends SchemaBase<any, any>, O> = InstanceType<ReturnType<typeof createTransformSchema>>;

/** External type of what transform() returns — output becomes U, input stays the source's input. */
export type TransformSchemaType<S extends SchemaBase<any, any>, U> = SchemaBase<U, S['_input']>;
