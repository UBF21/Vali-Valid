import { valid } from '../core/types';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';
import type { Schema as SchemaBase } from '../core/schema';

export function createNullableSchema(SchemaClass: typeof SchemaBase) {
  return class NullableSchema<S extends SchemaBase<any, any>> extends (SchemaClass as any) {
    constructor(private inner: S) {
      super();
      (this as any)._hasAsyncFlag = inner._hasAsync;
    }
    _parse(input: unknown, ctx: ParseContext): ParseResult<any> {
      if (input === null) return valid(null);
      return this.inner._parse(input, ctx);
    }
  };
}

export type NullableSchema<S extends SchemaBase<any, any>> = InstanceType<ReturnType<typeof createNullableSchema>>;

/** External type of what nullable() returns — decoupled from the factory class's own generics. */
export type NullableSchemaType<S extends SchemaBase<any, any>> = SchemaBase<S['_output'] | null, S['_input'] | null>;
