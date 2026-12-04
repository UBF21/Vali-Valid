import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';
import type { Schema as SchemaBase } from '../core/schema';

/** Factory producing the `NullableSchema` class. The resulting class short-circuits `null` input
 * straight through (never reaching `inner`'s checks), and otherwise delegates to `inner`. */
export function createNullableSchema(SchemaClass: typeof SchemaBase) {
  return class NullableSchema<S extends SchemaBase<any, any>> extends (SchemaClass as any) {
    constructor(public inner: S) {
      super();
      (this as any)._hasAsyncFlag = inner._hasAsync;
    }
    // See post-ship audit fix 2 — must run `.refine()`/`.superRefine()`/`.check()` added to THIS
    // wrapper, including on the `null` short-circuit (same reasoning as optional.ts).
    _parse(input: unknown, ctx: ParseContext): ParseResult<any> | Promise<ParseResult<any>> {
      if (input === null) return (this as any).runOwnChecks(null, ctx);
      const result = this.inner._parse(input, ctx);
      const applyOwn = (r: ParseResult<any>) => (r.status === 'invalid' ? r : (this as any).runOwnChecks((r as any).value, ctx));
      return result instanceof Promise ? result.then(applyOwn) : applyOwn(result);
    }
  };
}

/** Instance type produced by `createNullableSchema()` — internal plumbing, see the sibling `*Type` export below for the public-facing type. */
export type NullableSchema<S extends SchemaBase<any, any>> = InstanceType<ReturnType<typeof createNullableSchema>>;

/** External type of what nullable() returns — decoupled from the factory class's own generics. */
export type NullableSchemaType<S extends SchemaBase<any, any>> = SchemaBase<S['_output'] | null, S['_input'] | null>;
