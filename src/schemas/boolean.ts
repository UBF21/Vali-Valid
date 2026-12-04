import { Schema } from '../core/schema';
import { valid, INVALID, describeReceivedType } from '../core/types';
import { runChecks, runChecksAsync } from '../core/run-checks';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';

/** Schema for validating `boolean` values. No coercion — only literal `true`/`false` pass. */
export class BooleanSchema extends Schema<boolean> {
  // See src/schemas/string.ts's `_parse()` for why the declared return type stays sync-only
  // (`ParseResult<boolean>`) while the async branch casts its Promise through `unknown` — same
  // escape hatch, applied here so `.refine(async fn)`/`.check()` can register async validators.
  _parse(input: unknown, ctx: ParseContext): ParseResult<boolean> {
    if (typeof input !== 'boolean') {
      ctx.addIssue({ code: 'invalid_type', params: { expected: 'boolean', received: describeReceivedType(input) } });
      return INVALID;
    }
    if (this._hasAsync) {
      return runChecksAsync(this._checks, input, ctx).then((ok) => (ok ? valid(input) : INVALID)) as unknown as ParseResult<boolean>;
    }
    return runChecks(this._checks, input, ctx) ? valid(input) : INVALID;
  }
}

/** Creates a schema validating a `boolean` value. */
export function boolean(): BooleanSchema {
  return new BooleanSchema();
}
