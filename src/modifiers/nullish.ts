import { valid } from '../core/types';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';
import type { Schema as SchemaBase } from '../core/schema';

export function createNullishSchema(SchemaClass: typeof SchemaBase) {
  return class NullishSchema<S extends SchemaBase<any, any>> extends (SchemaClass as any) {
    constructor(private inner: S) {
      super();
      (this as any)._hasAsyncFlag = inner._hasAsync;
    }
    _parse(input: unknown, ctx: ParseContext): ParseResult<any> {
      if (input === null || input === undefined) return valid(input as null | undefined);
      return this.inner._parse(input, ctx);
    }
  };
}

export type NullishSchema<S extends SchemaBase<any, any>> = InstanceType<ReturnType<typeof createNullishSchema>>;

/** External type of what nullish() returns — decoupled from the factory class's own generics. */
export type NullishSchemaType<S extends SchemaBase<any, any>> = SchemaBase<S['_output'] | null | undefined, S['_input'] | null | undefined>;
