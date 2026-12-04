import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';
import type { Schema as SchemaBase } from '../core/schema';

/** Factory producing the `OptionalSchema` class (parameterized the same way as the other
 * modifier factories — see `schema.ts`'s module-scope `OptionalSchemaClass`). The resulting class
 * short-circuits `undefined` input straight through (never reaching `inner`'s checks), and
 * otherwise delegates to `inner`. */
export function createOptionalSchema(SchemaClass: typeof SchemaBase) {
  return class OptionalSchema<S extends SchemaBase<any, any>> extends (SchemaClass as any) {
    constructor(public inner: S) {
      super();
      (this as any)._hasAsyncFlag = inner._hasAsync;
    }
    // See post-ship audit fix 2 — must run `.refine()`/`.superRefine()`/`.check()` added to THIS
    // wrapper (not just delegate to `inner`), including on the `undefined` short-circuit: a user
    // chaining `.optional().refine(v => v === undefined || v > 0)` expects the refine to see both.
    _parse(input: unknown, ctx: ParseContext): ParseResult<any> | Promise<ParseResult<any>> {
      if (input === undefined) return (this as any).runOwnChecks(undefined, ctx);
      const result = this.inner._parse(input, ctx);
      const applyOwn = (r: ParseResult<any>) => (r.status === 'invalid' ? r : (this as any).runOwnChecks((r as any).value, ctx));
      return result instanceof Promise ? result.then(applyOwn) : applyOwn(result);
    }
  };
}

/** Instance type produced by `createOptionalSchema()` — internal plumbing, see the sibling `*Type` export below for the public-facing type. */
export type OptionalSchema<S extends SchemaBase<any, any>> = InstanceType<ReturnType<typeof createOptionalSchema>>;

/** External type of what optional() returns — decoupled from the factory class's own generics. */
export type OptionalSchemaType<S extends SchemaBase<any, any>> = SchemaBase<S['_output'] | undefined, S['_input'] | undefined>;
