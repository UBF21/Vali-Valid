import { Schema } from '../core/schema';
import { INVALID } from '../core/types';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';

/** Schema valid only for a single exact literal value (`===` comparison), e.g. `literal('foo')`. */
export class LiteralSchema<T extends string | number | boolean> extends Schema<T> {
  constructor(public readonly literalValue: T) { super(); }
  _parse(input: unknown, ctx: ParseContext): ParseResult<T> {
    if (input !== this.literalValue) {
      ctx.addIssue({ code: 'literal', params: { expected: this.literalValue } });
      return INVALID;
    }
    // See post-ship audit fix 1 — `.refine()`/`.superRefine()` must run, not silently no-op.
    return this.runOwnChecks(input as T, ctx) as unknown as ParseResult<T>;
  }
}

/** Creates a schema validating that the input is exactly `value` (`===`). */
export function literal<T extends string | number | boolean>(value: T): LiteralSchema<T> {
  return new LiteralSchema(value);
}
