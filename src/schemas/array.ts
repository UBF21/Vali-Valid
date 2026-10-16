import type { Schema as SchemaBase, AnySchema } from '../core/schema';
import { INVALID } from '../core/types';
import { withPathSegment } from '../core/context';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';
import { describeReceivedType } from '../core/types';
import * as v from '../validators/array';

export function createArraySchema(SchemaClass: typeof SchemaBase) {
  return class ArraySchema<T extends AnySchema> extends (SchemaClass as any) {
    constructor(public item: T) {
      super();
      (this as any)._hasAsyncFlag = item._hasAsync;
    }

    _parse(input: unknown, ctx: ParseContext): ParseResult<T['_output'][]> {
      if (!Array.isArray(input)) {
        ctx.addIssue({ code: 'invalid_type', params: { expected: 'array', received: describeReceivedType(input) } });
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
      if (anyInvalid) return INVALID;
      // Runs `.refine()`/`.superRefine()`/`.check()` via the shared base helper instead of a
      // hand-rolled loop — honors `criteriaMode: 'firstError'` and supports async checks (see
      // post-ship audit fix 1).
      return (this as any).runOwnChecks(output, ctx);
    }

    arrayMinLength(n: number, msg?: string) { return (this as any)._check('arrayMinLength', (val: unknown) => v.validateArrayMinLength(val, n), msg, { n }); }
    arrayMaxLength(n: number, msg?: string) { return (this as any)._check('arrayMaxLength', (val: unknown) => v.validateArrayMaxLength(val, n), msg, { n }); }
    arrayExactLength(n: number, msg?: string) { return (this as any)._check('arrayExactLength', (val: unknown) => v.validateArrayExactLength(val, n), msg, { n }); }
    arrayUnique(msg?: string) { return (this as any)._check('arrayUnique', v.validateArrayUnique, msg); }
    arrayContains(needle: unknown, msg?: string) { return (this as any)._check('arrayContains', (val: unknown) => v.validateArrayContains(val, needle), msg, { needle }); }
  };
}

/**
 * External type of what `array()`/`createArraySchema(...)` instances look like — decoupled from
 * the factory class's own generics (same convention as `OptionalSchemaType` in
 * `../modifiers/optional`).
 */
export type ArraySchema<T extends AnySchema> = SchemaBase<T['_output'][], T['_output'][]> & {
  arrayMinLength(n: number, msg?: string): ArraySchema<T>;
  arrayMaxLength(n: number, msg?: string): ArraySchema<T>;
  arrayExactLength(n: number, msg?: string): ArraySchema<T>;
  arrayUnique(msg?: string): ArraySchema<T>;
  arrayContains(needle: unknown, msg?: string): ArraySchema<T>;
};

// Standalone factory — `array(item)` is just `item.array()`.
export function array<T extends AnySchema>(item: T): ArraySchema<T> {
  return (item as unknown as { array(): ArraySchema<T> }).array();
}
