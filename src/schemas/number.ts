import { Schema } from '../core/schema';
import { valid, INVALID, describeReceivedType } from '../core/types';
import { runChecks, runChecksAsync } from '../core/run-checks';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';
import * as v from '../validators/number';

/** Schema for validating `number` values. `NaN` is always rejected at the type-check stage
 * (before any chained checks run) — it never reaches `.int()`/`.positive()`/etc. */
export class NumberSchema extends Schema<number> {
  // See src/schemas/string.ts's `_parse()` for why the declared return type stays sync-only
  // (`ParseResult<number>`) while the async branch casts its Promise through `unknown` — same
  // escape hatch, applied here so `NumberSchema.check()` can register async validators too.
  _parse(input: unknown, ctx: ParseContext): ParseResult<number> {
    if (typeof input !== 'number' || Number.isNaN(input)) {
      ctx.addIssue({ code: 'invalid_type', params: { expected: 'number', received: describeReceivedType(input) } });
      return INVALID;
    }
    if (this._hasAsync) {
      return runChecksAsync(this._checks, input, ctx).then((ok) => (ok ? valid(input) : INVALID)) as unknown as ParseResult<number>;
    }
    return runChecks(this._checks, input, ctx) ? valid(input) : INVALID;
  }

  int(msg?: string) { return this._check('integer', v.validateInteger, msg); }
  /** Fails unless `value > 0` — zero is NOT positive. */
  positive(msg?: string) { return this._check('numberPositive', v.validateNumberPositive, msg); }
  /** Fails unless `value < 0` — zero is NOT negative. */
  negative(msg?: string) { return this._check('numberNegative', v.validateNumberNegative, msg); }
  multipleOf(n: number, msg?: string) { return this._check('multipleOf', (val) => v.validateMultipleOf(val, n), msg, { n }); }
  /** Fails unless `min <= value <= max` — both bounds inclusive. */
  numberRange(min: number, max: number, msg?: string) { return this._check('numberRange', (val) => v.validateNumberRange(val, min, max), msg, { min, max }); }
  /** Fails unless `value > n` (strictly greater — exclusive bound; `value === n` fails). */
  greaterThan(n: number, msg?: string) { return this._check('greaterThan', (val) => v.validateGreaterThan(val, n), msg, { n }); }
  /** Fails unless `value < n` (strictly less — exclusive bound; `value === n` fails). */
  lessThan(n: number, msg?: string) { return this._check('lessThan', (val) => v.validateLessThan(val, n), msg, { n }); }
  /** Fails unless `value >= n` (inclusive bound; `value === n` passes). */
  greaterThanOrEqual(n: number, msg?: string) { return this._check('greaterThanOrEqual', (val) => v.validateGreaterThanOrEqual(val, n), msg, { n }); }
  /** Fails unless `value <= n` (inclusive bound; `value === n` passes). */
  lessThanOrEqual(n: number, msg?: string) { return this._check('lessThanOrEqual', (val) => v.validateLessThanOrEqual(val, n), msg, { n }); }
  /** Fails if `value` has more than `n` digits after the decimal point. */
  precision(n: number, msg?: string) { return this._check('precision', (val) => v.validatePrecision(val, n), msg, { n }); }
  finite(msg?: string) { return this._check('finite', v.validateFinite, msg); }
  /** Fails unless `value` is an integer in `0-65535` (inclusive) — a valid TCP/UDP port. */
  port(msg?: string) { return this._check('port', v.validatePort, msg); }

  /**
   * @alias Thin convenience alias for `.greaterThanOrEqual()` — same inclusive semantics
   * (`value >= n`). Provided for developers coming from Zod (`z.number().min()`, which is
   * inclusive); maps to the `*OrEqual` variant, NOT the exclusive `.greaterThan()` — passing
   * exactly `n` succeeds here, same as `.greaterThanOrEqual()`, unlike `.greaterThan()` which
   * would reject it. The canonical, documented method on this library is
   * `.greaterThanOrEqual()`. Error codes, i18n messages, and `.check()` registry lookups all use
   * the canonical name — this alias exists purely for chaining ergonomics.
   */
  min(n: number, msg?: string) { return this.greaterThanOrEqual(n, msg); }

  /**
   * @alias Thin convenience alias for `.lessThanOrEqual()` — same inclusive semantics
   * (`value <= n`). Provided for developers coming from Zod (`z.number().max()`, which is
   * inclusive); maps to the `*OrEqual` variant, NOT the exclusive `.lessThan()` — passing
   * exactly `n` succeeds here, same as `.lessThanOrEqual()`, unlike `.lessThan()` which would
   * reject it. The canonical, documented method on this library is `.lessThanOrEqual()`. Error
   * codes, i18n messages, and `.check()` registry lookups all use the canonical name — this
   * alias exists purely for chaining ergonomics.
   */
  max(n: number, msg?: string) { return this.lessThanOrEqual(n, msg); }

  // .check() (registry escape hatch) moved to the Schema base class — see post-ship audit fix 5.
}

/** Creates a schema validating a `number` (`NaN` rejected at the type-check stage — see `NumberSchema`). */
export function number(): NumberSchema {
  return new NumberSchema();
}
