import { Schema } from '../core/schema';
import { valid, INVALID, describeReceivedType } from '../core/types';
import { runChecks, runChecksAsync } from '../core/run-checks';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';
import { RULE_REGISTRY } from '../registry/rule-registry';
import * as v from '../validators/number';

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
  positive(msg?: string) { return this._check('numberPositive', v.validateNumberPositive, msg); }
  negative(msg?: string) { return this._check('numberNegative', v.validateNumberNegative, msg); }
  multipleOf(n: number, msg?: string) { return this._check('multipleOf', (val) => v.validateMultipleOf(val, n), msg, { n }); }
  numberRange(min: number, max: number, msg?: string) { return this._check('numberRange', (val) => v.validateNumberRange(val, min, max), msg, { min, max }); }
  greaterThan(n: number, msg?: string) { return this._check('greaterThan', (val) => v.validateGreaterThan(val, n), msg, { n }); }
  lessThan(n: number, msg?: string) { return this._check('lessThan', (val) => v.validateLessThan(val, n), msg, { n }); }
  greaterThanOrEqual(n: number, msg?: string) { return this._check('greaterThanOrEqual', (val) => v.validateGreaterThanOrEqual(val, n), msg, { n }); }
  lessThanOrEqual(n: number, msg?: string) { return this._check('lessThanOrEqual', (val) => v.validateLessThanOrEqual(val, n), msg, { n }); }
  precision(n: number, msg?: string) { return this._check('precision', (val) => v.validatePrecision(val, n), msg, { n }); }
  finite(msg?: string) { return this._check('finite', v.validateFinite, msg); }
  port(msg?: string) { return this._check('port', v.validatePort, msg); }

  // NOTE: deviates from the brief's `require('../registry/rule-registry')` — that identifier has no
  // type under this project's ESM-only tsconfig (no @types/node, module: esnext) and would fail
  // `tsc --noEmit`. A normal static import gives the exact same runtime behavior without needing
  // CommonJS interop (same correction applied in Task 7's StringSchema).
  check(name: string, ...args: unknown[]): this {
    const entry = RULE_REGISTRY.get(name);
    if (!entry) throw new Error(`[vali-valid] Unknown validator "${name}".`);
    if (entry.asyncFn) {
      return this._checkAsync(name, (val) => entry.asyncFn!(val, ...args), undefined, { args });
    }
    return this._check(name, (val) => entry.fn!(val, ...args), undefined, { args });
  }
}

export function number(): NumberSchema {
  return new NumberSchema();
}
