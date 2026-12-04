import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';
import type { Schema as SchemaBase } from '../core/schema';

/** Factory producing the `NullishSchema` class. The resulting class short-circuits both `null`
 * and `undefined` input straight through, and otherwise delegates to `inner` — equivalent to
 * combining `.optional()` and `.nullable()`. */
export function createNullishSchema(SchemaClass: typeof SchemaBase) {
  return class NullishSchema<S extends SchemaBase<any, any>> extends (SchemaClass as any) {
    constructor(public inner: S) {
      super();
      (this as any)._hasAsyncFlag = inner._hasAsync;
    }
    // See post-ship audit fix 2 — must run `.refine()`/`.superRefine()`/`.check()` added to THIS
    // wrapper, including on the `null`/`undefined` short-circuit (same reasoning as optional.ts).
    _parse(input: unknown, ctx: ParseContext): ParseResult<any> | Promise<ParseResult<any>> {
      if (input === null || input === undefined) return (this as any).runOwnChecks(input as null | undefined, ctx);
      const result = this.inner._parse(input, ctx);
      const applyOwn = (r: ParseResult<any>) => (r.status === 'invalid' ? r : (this as any).runOwnChecks((r as any).value, ctx));
      return result instanceof Promise ? result.then(applyOwn) : applyOwn(result);
    }
  };
}

/** Instance type produced by `createNullishSchema()` — internal plumbing, see the sibling `*Type` export below for the public-facing type. */
export type NullishSchema<S extends SchemaBase<any, any>> = InstanceType<ReturnType<typeof createNullishSchema>>;

/** External type of what nullish() returns — decoupled from the factory class's own generics. */
export type NullishSchemaType<S extends SchemaBase<any, any>> = SchemaBase<S['_output'] | null | undefined, S['_input'] | null | undefined>;
