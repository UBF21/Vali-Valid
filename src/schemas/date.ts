import { Schema } from '../core/schema';
import { valid, INVALID, describeReceivedType } from '../core/types';
import { runChecks, runChecksAsync } from '../core/run-checks';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';
import * as v from '../validators/date';

/** Schema for validating `Date` instances. Both an invalid `Date` object (e.g. `new Date('bad')`)
 * and any non-`Date` input are rejected at the type-check stage, before any chained checks run. */
export class DateSchema extends Schema<Date> {
  // See src/schemas/string.ts's `_parse()` for why the declared return type stays sync-only
  // (`ParseResult<Date>`) while the async branch casts its Promise through `unknown` — same
  // escape hatch, applied here so `.refine(async fn)`/`.check()` can register async validators.
  _parse(input: unknown, ctx: ParseContext): ParseResult<Date> {
    if (!(input instanceof Date) || Number.isNaN(input.getTime())) {
      ctx.addIssue({ code: 'invalid_type', params: { expected: 'date', received: describeReceivedType(input) } });
      return INVALID;
    }
    if (this._hasAsync) {
      return runChecksAsync(this._checks, input, ctx).then((ok) => (ok ? valid(input) : INVALID)) as unknown as ParseResult<Date>;
    }
    return runChecks(this._checks, input, ctx) ? valid(input) : INVALID;
  }

  /** Fails unless `value >= min` (inclusive bound; `value === min` passes). */
  minDate(min: Date, msg?: string) { return this._check('minDate', (val) => v.validateMinDate(val, min), msg, { min }); }
  /** Fails unless `value <= max` (inclusive bound; `value === max` passes). */
  maxDate(max: Date, msg?: string) { return this._check('maxDate', (val) => v.validateMaxDate(val, max), msg, { max }); }
  /** Fails unless `value` is strictly after `new Date()` at check time (exclusive — "now" itself fails). */
  futureDate(msg?: string) { return this._check('futureDate', v.validateFutureDate, msg); }
  /** Fails unless `value` is strictly before `new Date()` at check time (exclusive — "now" itself fails). */
  pastDate(msg?: string) { return this._check('pastDate', v.validatePastDate, msg); }
  /** Fails unless `value > ref` (strictly after — exclusive bound; `value === ref` fails). */
  dateAfter(ref: Date, msg?: string) { return this._check('dateAfter', (val) => v.validateDateAfter(val, ref), msg, { ref }); }
  /** Fails unless `value < ref` (strictly before — exclusive bound; `value === ref` fails). */
  dateBefore(ref: Date, msg?: string) { return this._check('dateBefore', (val) => v.validateDateBefore(val, ref), msg, { ref }); }
}

export function date(): DateSchema {
  return new DateSchema();
}
