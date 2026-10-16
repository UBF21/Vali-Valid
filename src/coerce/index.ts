import { INVALID } from '../core/types';
import { NumberSchema } from '../schemas/number';
import { StringSchema } from '../schemas/string';
import { DateSchema } from '../schemas/date';
import { BooleanSchema } from '../schemas/boolean';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';

// Each Coerce*Schema now extends the REAL leaf schema class instead of the base `Schema`
// directly, so `.int()`/`.positive()`/`.minLength()`/`.minDate()`/etc. (inherited chain
// methods) are available on `vv.coerce.*()` without needing `.pipe()`. `_parse()` only
// does the coercion; on success it delegates to `super._parse()` so the parent's own
// type-check (now trivially true) + `this._checks` (shared array, populated by both the
// inherited chain methods AND `.refine()`/`.superRefine()`) run exactly once.

class CoerceNumberSchema extends NumberSchema {
  _parse(input: unknown, ctx: ParseContext): ParseResult<number> {
    const n = Number(input);
    if (input === '' || Number.isNaN(n)) {
      ctx.addIssue({ code: 'coerceNumber', message: 'Cannot coerce to a number' });
      return INVALID;
    }
    return super._parse(n, ctx);
  }
}

class CoerceStringSchema extends StringSchema {
  _parse(input: unknown, ctx: ParseContext): ParseResult<string> {
    return super._parse(String(input), ctx);
  }
}

class CoerceDateSchema extends DateSchema {
  _parse(input: unknown, ctx: ParseContext): ParseResult<Date> {
    const d = new Date(input as string | number);
    if (Number.isNaN(d.getTime())) {
      ctx.addIssue({ code: 'coerceDate', message: 'Cannot coerce to a valid Date' });
      return INVALID;
    }
    return super._parse(d, ctx);
  }
}

const TRUTHY = new Set(['true', '1', 'yes', 'on']);
const FALSY = new Set(['false', '0', 'no', 'off', '']);

class CoerceBooleanSchema extends BooleanSchema {
  _parse(input: unknown, ctx: ParseContext): ParseResult<boolean> {
    if (typeof input === 'boolean') return super._parse(input, ctx);
    if (typeof input === 'string') {
      const lower = input.toLowerCase();
      if (TRUTHY.has(lower)) return super._parse(true, ctx);
      if (FALSY.has(lower)) return super._parse(false, ctx);
    }
    ctx.addIssue({ code: 'coerceBoolean', message: `Cannot coerce "${String(input)}" to boolean — expected one of: true/false/1/0/yes/no/on/off` });
    return INVALID;
  }
}

export const coerce = {
  number: () => new CoerceNumberSchema(),
  string: () => new CoerceStringSchema(),
  date: () => new CoerceDateSchema(),
  boolean: () => new CoerceBooleanSchema(),
};
