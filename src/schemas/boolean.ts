import { Schema } from '../core/schema';
import { valid, INVALID } from '../core/types';
import { runChecks } from '../core/run-checks';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';

export class BooleanSchema extends Schema<boolean> {
  _parse(input: unknown, ctx: ParseContext): ParseResult<boolean> {
    if (typeof input !== 'boolean') {
      ctx.addIssue({ code: 'invalid_type', message: 'Expected boolean' });
      return INVALID;
    }
    return runChecks(this._checks, input, ctx) ? valid(input) : INVALID;
  }
}

export function boolean(): BooleanSchema {
  return new BooleanSchema();
}
