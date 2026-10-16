import { Schema } from '../core/schema';
import { valid, INVALID } from '../core/types';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';

export class NativeEnumSchema<T extends Record<string, string | number>> extends Schema<T[keyof T]> {
  private valuesSet: Set<string | number>;
  constructor(enumObj: T) {
    super();
    this.valuesSet = new Set(Object.values(enumObj));
  }
  _parse(input: unknown, ctx: ParseContext): ParseResult<T[keyof T]> {
    if (typeof input !== 'string' && typeof input !== 'number') {
      ctx.addIssue({ code: 'nativeEnum', message: 'Expected a valid enum value' });
      return INVALID;
    }
    if (!this.valuesSet.has(input)) {
      ctx.addIssue({ code: 'nativeEnum', message: 'Expected a valid enum value', params: { options: Array.from(this.valuesSet) } });
      return INVALID;
    }
    return valid(input as T[keyof T]);
  }
}

export function nativeEnum<T extends Record<string, string | number>>(enumObj: T): NativeEnumSchema<T> {
  return new NativeEnumSchema(enumObj);
}
