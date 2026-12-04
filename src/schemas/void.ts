import { Schema } from '../core/schema';
import { valid, INVALID, describeReceivedType } from '../core/types';
import { runChecks, runChecksAsync } from '../core/run-checks';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';

/** Schema for validating `undefined` (TypeScript's `void` position). */
export class VoidSchema extends Schema<void> {
  _parse(input: unknown, ctx: ParseContext): ParseResult<void> {
    if (input !== undefined) {
      ctx.addIssue({ code: 'invalid_type', params: { expected: 'void', received: describeReceivedType(input) } });
      return INVALID;
    }
    if (this._hasAsync) {
      return runChecksAsync(this._checks, input, ctx).then((ok) => (ok ? valid(input as void) : INVALID)) as unknown as ParseResult<void>;
    }
    return runChecks(this._checks, input, ctx) ? valid(input as void) : INVALID;
  }
}

/** Creates a schema validating `undefined` (TypeScript's `void` position). */
export function voidSchema(): VoidSchema {
  return new VoidSchema();
}
