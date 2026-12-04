import { Schema } from '../core/schema';
import { INVALID } from '../core/types';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';

/** Schema valid for input matching one of the VALUES of a TypeScript native `enum` object
 * (string or numeric enum), e.g. `nativeEnum(Color)`. For a plain list of string literals, use
 * `enumSchema()` instead. */
export class NativeEnumSchema<T extends Record<string, string | number>> extends Schema<T[keyof T]> {
  private valuesSet: Set<string | number>;
  constructor(enumObj: T) {
    super();
    this.valuesSet = new Set(Object.values(enumObj));
  }

  /** The enum's distinct values, for introspection (e.g. `toJSONSchema()`). */
  get values(): Array<string | number> {
    return Array.from(this.valuesSet);
  }
  _parse(input: unknown, ctx: ParseContext): ParseResult<T[keyof T]> {
    if (typeof input !== 'string' && typeof input !== 'number') {
      ctx.addIssue({ code: 'nativeEnum' });
      return INVALID;
    }
    if (!this.valuesSet.has(input)) {
      ctx.addIssue({ code: 'nativeEnum', params: { options: Array.from(this.valuesSet) } });
      return INVALID;
    }
    // See post-ship audit fix 1 — `.refine()`/`.superRefine()` must run, not silently no-op.
    return this.runOwnChecks(input as T[keyof T], ctx) as unknown as ParseResult<T[keyof T]>;
  }
}

/** Creates a schema validating that the input is one of the values of a TypeScript `enum`/plain object. */
export function nativeEnum<T extends Record<string, string | number>>(enumObj: T): NativeEnumSchema<T> {
  return new NativeEnumSchema(enumObj);
}
