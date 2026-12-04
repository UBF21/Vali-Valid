import { Schema } from '../core/schema';
import type { AnySchema } from '../core/schema';
import { valid, INVALID, describeReceivedType } from '../core/types';
import { runChecks, runChecksAsync } from '../core/run-checks';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';

/**
 * Schema that validates `input instanceof Promise`. Structural check only — the resolved value is
 * NOT validated against the inner schema: this engine's `_parse()` contract returns either a
 * `ParseResult<T>` or a `Promise` that resolves to one, which can't also represent "the original
 * promise, now validated on resolution" without changing that contract. The inner schema is kept
 * for type inference (`vv.infer<typeof promise(string())>` reads as `Promise<string>`) and future
 * use, not enforced at parse time.
 */
export class PromiseSchema<T> extends Schema<Promise<T>> {
  /** Kept for introspection/type-inference purposes — not enforced at parse time, see class doc. */
  readonly innerSchema: AnySchema;

  constructor(inner: AnySchema) {
    super();
    this.innerSchema = inner;
  }

  _parse(input: unknown, ctx: ParseContext): ParseResult<Promise<T>> {
    if (!(input instanceof Promise)) {
      ctx.addIssue({ code: 'invalid_type', params: { expected: 'promise', received: describeReceivedType(input) } });
      return INVALID;
    }
    if (this._hasAsync) {
      return runChecksAsync(this._checks, input, ctx).then((ok) => (ok ? valid(input as Promise<T>) : INVALID)) as unknown as ParseResult<Promise<T>>;
    }
    return runChecks(this._checks, input, ctx) ? valid(input as Promise<T>) : INVALID;
  }
}

/** Creates a schema validating that the input is a `Promise` (structural check only — does not await or validate the resolved value; see `PromiseSchema`). */
export function promise<T>(inner: Schema<T, any>): PromiseSchema<T> {
  return new PromiseSchema(inner);
}
