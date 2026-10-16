import { valid } from '../core/types';
import { createRootContext } from '../core/context';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';
import type { Schema as SchemaBase } from '../core/schema';

export function createCatchSchema(SchemaClass: typeof SchemaBase) {
  return class CatchSchema<S extends SchemaBase<any, any>> extends (SchemaClass as any) {
    constructor(private inner: S, private fallback: S['_output'] | (() => S['_output'])) {
      super();
      (this as any)._hasAsyncFlag = inner._hasAsync;
    }
    _parse(input: unknown, _ctx: ParseContext): ParseResult<any> {
      // catch() isolates failures into its own sub-context so inner issues never
      // leak into the parent's issue list — only the fallback (or success) does.
      const subCtx = createRootContext(input);
      const result = this.inner._parse(input, subCtx);
      if (result.status === 'invalid' || subCtx.issues.length > 0) {
        const value = typeof this.fallback === 'function' ? (this.fallback as () => S['_output'])() : this.fallback;
        return valid(value);
      }
      return result;
    }
  };
}

export type CatchSchema<S extends SchemaBase<any, any>> = InstanceType<ReturnType<typeof createCatchSchema>>;

/** External type of what catch() returns — neither input nor output type changes. */
export type CatchSchemaType<S extends SchemaBase<any, any>> = SchemaBase<S['_output'], S['_input']>;
