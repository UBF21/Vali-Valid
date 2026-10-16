import { Schema, __setArraySchemaCtor } from '../core/schema';
import type { AnySchema } from '../core/schema';
import { valid, INVALID } from '../core/types';
import { withPathSegment } from '../core/context';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';
import * as v from '../validators/array';

export class ArraySchema<T extends AnySchema> extends Schema<T['_output'][]> {
  constructor(private item: T) {
    super();
    this._hasAsyncFlag = item._hasAsync;
  }

  _parse(input: unknown, ctx: ParseContext): ParseResult<T['_output'][]> {
    if (!Array.isArray(input)) {
      ctx.addIssue({ code: 'invalid_type', message: 'Expected an array' });
      return INVALID;
    }
    const output: T['_output'][] = [];
    let anyInvalid = false;
    for (let i = 0; i < input.length; i++) {
      const result = withPathSegment(ctx, i, () => this.item._parse(input[i], ctx));
      if (result instanceof Promise) throw new Error('[vali-valid] Async item in a sync array parse — use parseAsync().');
      if (result.status === 'invalid') { anyInvalid = true; if (ctx.criteriaMode === 'firstError') break; }
      else output.push(result.value);
    }
    for (const check of this._checks) {
      if (!check.validate(input, ctx)) {
        anyInvalid = true;
        ctx.addIssue({ code: check.code, message: check.msg, params: check.params });
      }
    }
    return anyInvalid ? INVALID : valid(output);
  }

  arrayMinLength(n: number, msg?: string) { return this._check('arrayMinLength', (val) => v.validateArrayMinLength(val, n), msg, { n }); }
  arrayMaxLength(n: number, msg?: string) { return this._check('arrayMaxLength', (val) => v.validateArrayMaxLength(val, n), msg, { n }); }
  arrayExactLength(n: number, msg?: string) { return this._check('arrayExactLength', (val) => v.validateArrayExactLength(val, n), msg, { n }); }
  arrayUnique(msg?: string) { return this._check('arrayUnique', v.validateArrayUnique, msg); }
  arrayContains(needle: unknown, msg?: string) { return this._check('arrayContains', (val) => v.validateArrayContains(val, needle), msg, { needle }); }
}

export function array<T extends AnySchema>(item: T): ArraySchema<T> {
  return new ArraySchema(item);
}

// Registers this constructor so `Schema.prototype.array()` can build an `ArraySchema` without
// schema.ts needing a circular top-level value import of this module — see `__setArraySchemaCtor`.
__setArraySchemaCtor(ArraySchema as unknown as new (item: AnySchema) => AnySchema);
