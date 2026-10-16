import { valid } from '../core/types';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';
import type { Schema as SchemaBase } from '../core/schema';

export function createOptionalSchema(SchemaClass: typeof SchemaBase) {
  return class OptionalSchema<S extends SchemaBase<any, any>> extends (SchemaClass as any) {
    constructor(private inner: S) {
      super();
      (this as any)._hasAsyncFlag = inner._hasAsync;
    }
    _parse(input: unknown, ctx: ParseContext): ParseResult<any> {
      if (input === undefined) return valid(undefined);
      return this.inner._parse(input, ctx);
    }
  };
}

export type OptionalSchema<S extends SchemaBase<any, any>> = InstanceType<ReturnType<typeof createOptionalSchema>>;

/** External type of what optional() returns — decoupled from the factory class's own generics. */
export type OptionalSchemaType<S extends SchemaBase<any, any>> = SchemaBase<S['_output'] | undefined, S['_input'] | undefined>;
