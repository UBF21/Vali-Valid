import { Schema } from '../core/schema';
import { valid, INVALID, describeReceivedType } from '../core/types';
import { runChecks } from '../core/run-checks';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';

/** Schema for validating `boolean` values. No coercion — only literal `true`/`false` pass. */
export class BooleanSchema extends Schema<boolean> {
  _parse(input: unknown, ctx: ParseContext): ParseResult<boolean> {
    if (typeof input !== 'boolean') {
      ctx.addIssue({ code: 'invalid_type', params: { expected: 'boolean', received: describeReceivedType(input) } });
      return INVALID;
    }
    return runChecks(this._checks, input, ctx) ? valid(input) : INVALID;
  }
}

export function boolean(): BooleanSchema {
  return new BooleanSchema();
}
