import { Schema } from '../core/schema';
import { valid, INVALID } from '../core/types';
import { runChecks } from '../core/run-checks';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';

export class BigIntSchema extends Schema<bigint> {
  _parse(input: unknown, ctx: ParseContext): ParseResult<bigint> {
    if (typeof input !== 'bigint') {
      ctx.addIssue({ code: 'invalid_type', message: 'Expected bigint' });
      return INVALID;
    }
    return runChecks(this._checks, input, ctx) ? valid(input) : INVALID;
  }
}

export function bigint(): BigIntSchema {
  return new BigIntSchema();
}
