import { Schema } from '../core/schema';
import { INVALID } from '../core/types';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';

class CoerceNumberSchema extends Schema<number, unknown> {
  _parse(input: unknown, ctx: ParseContext): ParseResult<number> {
    const n = Number(input);
    if (input === '' || Number.isNaN(n)) {
      ctx.addIssue({ code: 'coerceNumber', message: 'Cannot coerce to a number' });
      return INVALID;
    }
    // See post-ship audit fix 1 — `.refine()`/`.superRefine()` must run on coerced schemas too.
    return this.runOwnChecks(n, ctx) as ParseResult<number>;
  }
}

class CoerceStringSchema extends Schema<string, unknown> {
  _parse(input: unknown, ctx: ParseContext): ParseResult<string> {
    return this.runOwnChecks(String(input), ctx) as ParseResult<string>;
  }
}

class CoerceDateSchema extends Schema<Date, unknown> {
  _parse(input: unknown, ctx: ParseContext): ParseResult<Date> {
    const d = new Date(input as string | number);
    if (Number.isNaN(d.getTime())) {
      ctx.addIssue({ code: 'coerceDate', message: 'Cannot coerce to a valid Date' });
      return INVALID;
    }
    return this.runOwnChecks(d, ctx) as ParseResult<Date>;
  }
}

const TRUTHY = new Set(['true', '1', 'yes', 'on']);
const FALSY = new Set(['false', '0', 'no', 'off', '']);

class CoerceBooleanSchema extends Schema<boolean, unknown> {
  _parse(input: unknown, ctx: ParseContext): ParseResult<boolean> {
    if (typeof input === 'boolean') return this.runOwnChecks(input, ctx) as ParseResult<boolean>;
    if (typeof input === 'string') {
      const lower = input.toLowerCase();
      if (TRUTHY.has(lower)) return this.runOwnChecks(true, ctx) as ParseResult<boolean>;
      if (FALSY.has(lower)) return this.runOwnChecks(false, ctx) as ParseResult<boolean>;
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
