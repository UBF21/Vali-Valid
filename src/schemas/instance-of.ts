import { Schema } from '../core/schema';
import { valid, INVALID, describeReceivedType } from '../core/types';
import { runChecks, runChecksAsync } from '../core/run-checks';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Class<T> = new (...args: any[]) => T;

/** Schema that validates `input instanceof cls` (subclass instances pass too). */
export class InstanceOfSchema<T> extends Schema<T> {
  constructor(private cls: Class<T>) {
    super();
  }

  _parse(input: unknown, ctx: ParseContext): ParseResult<T> {
    if (!(input instanceof this.cls)) {
      ctx.addIssue({ code: 'invalid_type', params: { expected: this.cls.name, received: describeReceivedType(input) } });
      return INVALID;
    }
    if (this._hasAsync) {
      return runChecksAsync(this._checks, input, ctx).then((ok) => (ok ? valid(input) : INVALID)) as unknown as ParseResult<T>;
    }
    return runChecks(this._checks, input, ctx) ? valid(input) : INVALID;
  }
}

/** Creates a schema validating that the input is an `instanceof cls`. */
export function instanceOf<T>(cls: Class<T>): InstanceOfSchema<T> {
  return new InstanceOfSchema(cls);
}
