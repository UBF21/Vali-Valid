import { Schema } from '../core/schema';
import { valid, INVALID, describeReceivedType } from '../core/types';
import { runChecks, runChecksAsync } from '../core/run-checks';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';

/** Schema for validating `symbol` values. */
export class SymbolSchema extends Schema<symbol> {
  _parse(input: unknown, ctx: ParseContext): ParseResult<symbol> {
    if (typeof input !== 'symbol') {
      ctx.addIssue({ code: 'invalid_type', params: { expected: 'symbol', received: describeReceivedType(input) } });
      return INVALID;
    }
    if (this._hasAsync) {
      return runChecksAsync(this._checks, input, ctx).then((ok) => (ok ? valid(input) : INVALID)) as unknown as ParseResult<symbol>;
    }
    return runChecks(this._checks, input, ctx) ? valid(input) : INVALID;
  }
}

/** Creates a schema validating a `symbol` value. */
export function symbol(): SymbolSchema {
  return new SymbolSchema();
}
