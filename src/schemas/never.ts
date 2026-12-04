import { Schema } from '../core/schema';
import { INVALID, describeReceivedType } from '../core/types';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';

/** Schema that rejects every input, including `undefined`. */
export class NeverSchema extends Schema<never> {
  _parse(input: unknown, ctx: ParseContext): ParseResult<never> {
    ctx.addIssue({ code: 'invalid_type', params: { expected: 'never', received: describeReceivedType(input) } });
    return INVALID;
  }
}

/** Creates a schema that rejects every input, including `undefined`. */
export function never(): NeverSchema {
  return new NeverSchema();
}
