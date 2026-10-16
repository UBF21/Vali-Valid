import { Schema } from '../core/schema';
import { valid, INVALID } from '../core/types';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';

export class LiteralSchema<T extends string | number | boolean> extends Schema<T> {
  constructor(public readonly literalValue: T) { super(); }
  _parse(input: unknown, ctx: ParseContext): ParseResult<T> {
    if (input !== this.literalValue) {
      ctx.addIssue({ code: 'literal', message: `Expected literal value ${JSON.stringify(this.literalValue)}`, params: { expected: this.literalValue } });
      return INVALID;
    }
    return valid(input as T);
  }
}

export function literal<T extends string | number | boolean>(value: T): LiteralSchema<T> {
  return new LiteralSchema(value);
}
