import { Schema } from '../core/schema';
import { INVALID } from '../core/types';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';

/** Schema valid for input matching one of a fixed list of string literals, e.g.
 * `enumSchema(['a', 'b', 'c'] as const)`. For a TypeScript native `enum` object, use
 * `nativeEnum()` instead. */
export class EnumSchema<T extends readonly string[]> extends Schema<T[number]> {
  constructor(public values: T) { super(); }
  _parse(input: unknown, ctx: ParseContext): ParseResult<T[number]> {
    if (typeof input !== 'string' || !this.values.includes(input)) {
      ctx.addIssue({ code: 'enum', params: { options: this.values } });
      return INVALID;
    }
    // See post-ship audit fix 1 — `.refine()`/`.superRefine()` must run, not silently no-op.
    return this.runOwnChecks(input as T[number], ctx) as unknown as ParseResult<T[number]>;
  }
}

/** Creates a schema validating that the input is one of the given string literals. */
export function enumSchema<T extends readonly string[]>(values: T): EnumSchema<T> {
  return new EnumSchema(values);
}
