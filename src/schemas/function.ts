import { Schema } from '../core/schema';
import { valid, INVALID, describeReceivedType } from '../core/types';
import { runChecks, runChecksAsync } from '../core/run-checks';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';

/**
 * Schema for validating that a value is a function. Structural check only — unlike Zod's
 * `z.function()`, this does NOT wrap the function to validate its arguments or return value at
 * call time; this library validates data, not call contracts. `.args()`/`.returns()` are out of
 * scope — add them only if a real use case needs runtime-checked function signatures.
 */
// eslint-disable-next-line @typescript-eslint/ban-types
export class FunctionSchema extends Schema<Function> {
  // eslint-disable-next-line @typescript-eslint/ban-types
  _parse(input: unknown, ctx: ParseContext): ParseResult<Function> {
    if (typeof input !== 'function') {
      ctx.addIssue({ code: 'invalid_type', params: { expected: 'function', received: describeReceivedType(input) } });
      return INVALID;
    }
    if (this._hasAsync) {
      // eslint-disable-next-line @typescript-eslint/ban-types
      return runChecksAsync(this._checks, input, ctx).then((ok) => (ok ? valid(input) : INVALID)) as unknown as ParseResult<Function>;
    }
    return runChecks(this._checks, input, ctx) ? valid(input) : INVALID;
  }
}

/** Creates a schema validating that the input is a function (see `FunctionSchema` for scope). */
export function functionSchema(): FunctionSchema {
  return new FunctionSchema();
}
