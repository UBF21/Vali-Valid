import { Schema } from '../core/schema';
import { valid, INVALID, describeReceivedType } from '../core/types';
import { runChecks, runChecksAsync } from '../core/run-checks';
import { getDefaultTimezone } from '../core/timezone';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';
import * as v from '../validators/date';

/** Options shared by every calendar-aware date check (`minAge`/`maxAge`/`isWeekday`/`isWeekend`/
 * `isToday`) — `timezone` omitted falls back to `setDefaultTimezone()`'s global value, which
 * itself defaults to `undefined` (the JS runtime's own local timezone). */
export interface DateTimezoneOptions {
  timezone?: string;
}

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
  /** Fails unless `value` (a birthdate) is at least `years` years ago — "age >= years", as
   * observed in `options.timezone` (falls back to `setDefaultTimezone()`'s global, then to the
   * runtime's own local timezone). */
  minAge(years: number, msg?: string, options?: DateTimezoneOptions) {
    const tz = options?.timezone ?? getDefaultTimezone();
    return this._check('minAge', (val) => v.validateMinAge(val, years, tz), msg, { years });
  }
  /** Fails unless `value` (a birthdate) is at most `years` years ago — "age <= years" (same
   * timezone resolution as `.minAge()`). */
  maxAge(years: number, msg?: string, options?: DateTimezoneOptions) {
    const tz = options?.timezone ?? getDefaultTimezone();
    return this._check('maxAge', (val) => v.validateMaxAge(val, years, tz), msg, { years });
  }
  /** Fails unless `from <= value <= to` (inclusive both ends) — a convenience combo over chaining
   * `.minDate()`/`.maxDate()`. Compares absolute instants, so no timezone option applies. */
  dateBetween(from: Date, to: Date, msg?: string) { return this._check('dateBetween', (val) => v.validateDateBetween(val, from, to), msg, { from, to }); }
  /** Fails unless `value` falls on Monday-Friday, as observed in `options.timezone` (same
   * resolution as `.minAge()`). */
  isWeekday(msg?: string, options?: DateTimezoneOptions) {
    const tz = options?.timezone ?? getDefaultTimezone();
    return this._check('isWeekday', (val) => v.validateIsWeekday(val, tz), msg);
  }
  /** Fails unless `value` falls on Saturday or Sunday, as observed in `options.timezone` (same
   * resolution as `.minAge()`). */
  isWeekend(msg?: string, options?: DateTimezoneOptions) {
    const tz = options?.timezone ?? getDefaultTimezone();
    return this._check('isWeekend', (val) => v.validateIsWeekend(val, tz), msg);
  }
  /** Fails unless `value` is strictly in the future but no more than `ms` milliseconds from now.
   * Compares absolute instants, so no timezone option applies. */
  withinNext(ms: number, msg?: string) { return this._check('withinNext', (val) => v.validateWithinNext(val, ms), msg, { ms }); }
  /** Fails unless `value` is strictly in the past but no more than `ms` milliseconds ago.
   * Compares absolute instants, so no timezone option applies. */
  withinLast(ms: number, msg?: string) { return this._check('withinLast', (val) => v.validateWithinLast(val, ms), msg, { ms }); }
  /** Fails unless `value` falls on today's calendar date, as observed in `options.timezone`
   * (same resolution as `.minAge()`). */
  isToday(msg?: string, options?: DateTimezoneOptions) {
    const tz = options?.timezone ?? getDefaultTimezone();
    return this._check('isToday', (val) => v.validateIsToday(val, tz), msg);
  }
}

/** Creates a schema validating a `Date` instance (see `.dateFormat()`/`.coerce` for parsing from a string). */
export function date(): DateSchema {
  return new DateSchema();
}
