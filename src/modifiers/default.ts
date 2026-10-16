import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';
import type { Schema as SchemaBase } from '../core/schema';

export function createDefaultSchema(SchemaClass: typeof SchemaBase) {
  return class DefaultSchema<S extends SchemaBase<any, any>> extends (SchemaClass as any) {
    constructor(private inner: S, private defaultValue: S['_output'] | (() => S['_output'])) {
      super();
      (this as any)._hasAsyncFlag = inner._hasAsync;
    }
    _parse(input: unknown, ctx: ParseContext): ParseResult<any> {
      const resolved = input === undefined
        ? (typeof this.defaultValue === 'function' ? (this.defaultValue as () => S['_output'])() : this.defaultValue)
        : input;
      return this.inner._parse(resolved, ctx);
    }
  };
}

export type DefaultSchema<S extends SchemaBase<any, any>> = InstanceType<ReturnType<typeof createDefaultSchema>>;

/** External type of what default() returns — output stays required, input becomes optional. */
export type DefaultSchemaType<S extends SchemaBase<any, any>> = SchemaBase<S['_output'], S['_input'] | undefined>;
