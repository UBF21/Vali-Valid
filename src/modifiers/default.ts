import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';
import type { Schema as SchemaBase } from '../core/schema';

/** Factory producing the `DefaultSchema` class — see `Schema.default()`'s doc for the full
 * default-vs-catch semantics. The resulting class substitutes `undefined` input with the resolved
 * default BEFORE calling `inner._parse()`, so the default is validated like any other input. */
export function createDefaultSchema(SchemaClass: typeof SchemaBase) {
  return class DefaultSchema<S extends SchemaBase<any, any>> extends (SchemaClass as any) {
    constructor(public inner: S, public defaultValue: S['_output'] | (() => S['_output'])) {
      super();
      (this as any)._hasAsyncFlag = inner._hasAsync;
    }
    // See post-ship audit fix 2 — must run `.refine()`/`.superRefine()`/`.check()` added to THIS
    // wrapper. Checks run against the FINAL resolved value (the substituted default included) —
    // a refine chained after `.default(x)` is reasonably expected to apply to whatever value the
    // schema actually produces, same as every other container schema in this codebase.
    _parse(input: unknown, ctx: ParseContext): ParseResult<any> | Promise<ParseResult<any>> {
      const resolved = input === undefined
        ? (typeof this.defaultValue === 'function' ? (this.defaultValue as () => S['_output'])() : this.defaultValue)
        : input;
      const result = this.inner._parse(resolved, ctx);
      const applyOwn = (r: ParseResult<any>) => (r.status === 'invalid' ? r : (this as any).runOwnChecks((r as any).value, ctx));
      return result instanceof Promise ? result.then(applyOwn) : applyOwn(result);
    }
  };
}

export type DefaultSchema<S extends SchemaBase<any, any>> = InstanceType<ReturnType<typeof createDefaultSchema>>;

/** External type of what default() returns — output stays required, input becomes optional. */
export type DefaultSchemaType<S extends SchemaBase<any, any>> = SchemaBase<S['_output'], S['_input'] | undefined>;
