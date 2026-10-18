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

/**
 * `vv.coerce.number()` — coerces via `Number(input)` before running the normal `NumberSchema`
 * checks. Rejects `''` and anything that yields `NaN` (e.g. `"abc"`, `undefined`) with a
 * `coerceNumber` issue rather than passing `NaN` through. Inherits the full `NumberSchema` chain
 * API (`.int()`, `.positive()`, `.min()`, etc.) since coercion happens first and the rest of the
 * pipeline runs unchanged via `super._parse()`.
 */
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

/**
 * `vv.coerce.string()` — coerces via `String(input)` (so `123` -> `"123"`, `null` -> `"null"`,
 * `undefined` -> `"undefined"`) before running the normal `StringSchema` checks. Never fails at
 * the coercion step itself — `String(...)` always produces a string. Inherits the full
 * `StringSchema` chain API (`.minLength()`, `.email()`, etc.).
 */
class CoerceStringSchema extends StringSchema {
  _parse(input: unknown, ctx: ParseContext): ParseResult<string> {
    return super._parse(String(input), ctx);
  }
}

/**
 * `vv.coerce.date()` — coerces via `new Date(input)` (accepts a timestamp number or a
 * date-parseable string) before running the normal `DateSchema` checks. Rejects an invalid
 * result (`NaN` time) with a `coerceDate` issue. Inherits the full `DateSchema` chain API
 * (`.minDate()`, `.maxDate()`, etc.).
 */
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

/** Case-insensitive strings that coerce to `true` for `coerce.boolean()`. */
const TRUTHY = new Set(['true', '1', 'yes', 'on']);
/** Case-insensitive strings that coerce to `false` for `coerce.boolean()` — note the empty
 * string `''` coerces to `false`, it is not rejected as "missing". */
const FALSY = new Set(['false', '0', 'no', 'off', '']);

/**
 * `vv.coerce.boolean()` — an actual `boolean` passes through unchanged; a `string` is matched
 * case-insensitively against `TRUTHY` (`"true"`/`"1"`/`"yes"`/`"on"`) or `FALSY`
 * (`"false"`/`"0"`/`"no"`/`"off"`/`""`). Any other type, or a string in neither set (e.g.
 * `"maybe"`), fails with a `coerceBoolean` issue. Inherits the full `BooleanSchema` chain API.
 */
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

/**
 * Coercing schema factories — each converts the raw input to the target type BEFORE running the
 * normal schema checks, then runs the full chain API of its real leaf-schema counterpart (so
 * `.int()`, `.minLength()`, `.minDate()`, etc. are all available directly, no `.pipe()` needed).
 * Useful for form fields / query-string params that arrive as strings but should validate as
 * number/date/boolean.
 */
export const coerce = {
  number: () => new CoerceNumberSchema(),
  string: () => new CoerceStringSchema(),
  date: () => new CoerceDateSchema(),
  boolean: () => new CoerceBooleanSchema(),
};
