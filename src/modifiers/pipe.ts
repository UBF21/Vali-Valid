import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';
import type { Schema as SchemaBase } from '../core/schema';

/** Factory producing the `PipeSchema` class. The resulting class parses with `source` first, and
 * only on success feeds the resulting value into `target._parse()` — so `target` validates
 * `source`'s OUTPUT type, not the original raw input. */
export function createPipeSchema(SchemaClass: typeof SchemaBase) {
  return class PipeSchema<S extends SchemaBase<any, any>, T extends SchemaBase<any, any>> extends (SchemaClass as any) {
    constructor(public source: S, public target: T) {
      super();
      (this as any)._hasAsyncFlag = source._hasAsync || target._hasAsync;
    }
    // BUG FIX (round-3 stress test): must run `.refine()`/`.superRefine()`/`.check()` chained
    // onto THIS pipe wrapper (via the shared `runOwnChecks()` helper, same convention as every
    // other modifier — optional/nullable/nullish/default/catch/transform). Previously this
    // method returned `target._parse(...)`'s result directly, which skipped `this._checks`
    // entirely — any check chained after `.pipe(...)` was silently never invoked.
    _parse(input: unknown, ctx: ParseContext): ParseResult<T['_output']> | Promise<ParseResult<T['_output']>> {
      const applyOwn = (r: ParseResult<T['_output']>): ParseResult<T['_output']> | Promise<ParseResult<T['_output']>> =>
        r.status === 'invalid' ? r : (this as any).runOwnChecks(r.value, ctx);
      const sourceResult = this.source._parse(input, ctx);
      if (sourceResult instanceof Promise) {
        return sourceResult.then(async (r: ParseResult<S['_output']>) => {
          if (r.status === 'invalid') return r as ParseResult<T['_output']>;
          const targetResult = this.target._parse(r.value, ctx);
          const resolved = targetResult instanceof Promise ? await targetResult : targetResult;
          return applyOwn(resolved as ParseResult<T['_output']>);
        }) as Promise<ParseResult<T['_output']>>;
      }
      if (sourceResult.status === 'invalid') return sourceResult as ParseResult<T['_output']>;
      const targetResult = this.target._parse(sourceResult.value, ctx) as ParseResult<T['_output']> | Promise<ParseResult<T['_output']>>;
      return targetResult instanceof Promise ? targetResult.then(applyOwn) : applyOwn(targetResult);
    }
  };
}

/** Instance type produced by `createPipeSchema()` — internal plumbing, see the sibling `*Type` export below for the public-facing type. */
export type PipeSchema<S extends SchemaBase<any, any>, T extends SchemaBase<any, any>> = InstanceType<ReturnType<typeof createPipeSchema>>;

/** External type of what pipe() returns — output becomes the target's output, input stays the source's input. */
export type PipeSchemaType<S extends SchemaBase<any, any>, T extends SchemaBase<any, any>> = SchemaBase<T['_output'], S['_input']>;
