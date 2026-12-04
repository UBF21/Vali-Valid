import { Schema } from '../core/schema';
import { valid, INVALID, describeReceivedType } from '../core/types';
import { runChecks, runChecksAsync } from '../core/run-checks';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';

/** Schema for validating `bigint` values. No coercion from `number`/`string` — only an actual
 * `bigint` (e.g. `5n`) passes. */
export class BigIntSchema extends Schema<bigint> {
  // See src/schemas/string.ts's `_parse()` for why the declared return type stays sync-only
  // (`ParseResult<bigint>`) while the async branch casts its Promise through `unknown` — same
  // escape hatch, applied here so `.refine(async fn)`/`.check()` can register async validators.
  _parse(input: unknown, ctx: ParseContext): ParseResult<bigint> {
    if (typeof input !== 'bigint') {
      ctx.addIssue({ code: 'invalid_type', params: { expected: 'bigint', received: describeReceivedType(input) } });
      return INVALID;
    }
    if (this._hasAsync) {
      return runChecksAsync(this._checks, input, ctx).then((ok) => (ok ? valid(input) : INVALID)) as unknown as ParseResult<bigint>;
    }
    return runChecks(this._checks, input, ctx) ? valid(input) : INVALID;
  }
}

/** Creates a schema validating a `bigint` value. */
export function bigint(): BigIntSchema {
  return new BigIntSchema();
}
