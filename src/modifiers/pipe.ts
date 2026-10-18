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
    _parse(input: unknown, ctx: ParseContext): ParseResult<T['_output']> | Promise<ParseResult<T['_output']>> {
      const sourceResult = this.source._parse(input, ctx);
      if (sourceResult instanceof Promise) {
        return sourceResult.then((r: ParseResult<S['_output']>) =>
          r.status === 'invalid' ? r : this.target._parse(r.value, ctx)
        ) as Promise<ParseResult<T['_output']>>;
      }
      if (sourceResult.status === 'invalid') return sourceResult as ParseResult<T['_output']>;
      return this.target._parse(sourceResult.value, ctx) as ParseResult<T['_output']> | Promise<ParseResult<T['_output']>>;
    }
  };
}

export type PipeSchema<S extends SchemaBase<any, any>, T extends SchemaBase<any, any>> = InstanceType<ReturnType<typeof createPipeSchema>>;

/** External type of what pipe() returns — output becomes the target's output, input stays the source's input. */
export type PipeSchemaType<S extends SchemaBase<any, any>, T extends SchemaBase<any, any>> = SchemaBase<T['_output'], S['_input']>;
