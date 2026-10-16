import { Schema } from '../core/schema';
import { valid, INVALID, describeReceivedType } from '../core/types';
import { runChecks } from '../core/run-checks';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';
import * as v from '../validators/date';

export class DateSchema extends Schema<Date> {
  _parse(input: unknown, ctx: ParseContext): ParseResult<Date> {
    if (!(input instanceof Date) || Number.isNaN(input.getTime())) {
      ctx.addIssue({ code: 'invalid_type', params: { expected: 'date', received: describeReceivedType(input) } });
      return INVALID;
    }
    return runChecks(this._checks, input, ctx) ? valid(input) : INVALID;
  }

  minDate(min: Date, msg?: string) { return this._check('minDate', (val) => v.validateMinDate(val, min), msg, { min }); }
  maxDate(max: Date, msg?: string) { return this._check('maxDate', (val) => v.validateMaxDate(val, max), msg, { max }); }
  futureDate(msg?: string) { return this._check('futureDate', v.validateFutureDate, msg); }
  pastDate(msg?: string) { return this._check('pastDate', v.validatePastDate, msg); }
  dateAfter(ref: Date, msg?: string) { return this._check('dateAfter', (val) => v.validateDateAfter(val, ref), msg, { ref }); }
  dateBefore(ref: Date, msg?: string) { return this._check('dateBefore', (val) => v.validateDateBefore(val, ref), msg, { ref }); }
}

export function date(): DateSchema {
  return new DateSchema();
}
