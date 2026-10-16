import { Schema } from '../core/schema';
import { valid, INVALID, describeReceivedType } from '../core/types';
import { runChecks } from '../core/run-checks';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';

export class BigIntSchema extends Schema<bigint> {
  _parse(input: unknown, ctx: ParseContext): ParseResult<bigint> {
    if (typeof input !== 'bigint') {
      ctx.addIssue({ code: 'invalid_type', params: { expected: 'bigint', received: describeReceivedType(input) } });
      return INVALID;
    }
    return runChecks(this._checks, input, ctx) ? valid(input) : INVALID;
  }
}

export function bigint(): BigIntSchema {
  return new BigIntSchema();
}
