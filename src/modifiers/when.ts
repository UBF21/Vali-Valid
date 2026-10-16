import type { Schema as SchemaBase, AnySchema } from '../core/schema';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';

type IsPredicate = (...values: unknown[]) => boolean;

export interface WhenConfig<Base extends AnySchema> {
  is: unknown | IsPredicate;
  then: Base;
  otherwise?: Base;
}

export function createWhenSchema(SchemaClass: typeof SchemaBase) {
  return class WhenSchema<Base extends AnySchema> extends (SchemaClass as any) {
    constructor(private base: Base, protected readonly fields: string[], private config: WhenConfig<Base>) {
      super();
      (this as any)._hasAsyncFlag =
        base._hasAsync || config.then._hasAsync || (config.otherwise?._hasAsync ?? false);
    }

    _parse(input: unknown, ctx: ParseContext): ParseResult<Base['_output']> | Promise<ParseResult<Base['_output']>> {
      const parent = (ctx.parent ?? {}) as Record<string, unknown>;
      const watchedValues = this.fields.map((f) => parent[f]);
      const matches =
        typeof this.config.is === 'function'
          ? (this.config.is as IsPredicate)(...watchedValues)
          : watchedValues.length === 1 && watchedValues[0] === this.config.is;
      const target = matches ? this.config.then : (this.config.otherwise ?? this.base);
      return target._parse(input, ctx) as ParseResult<Base['_output']> | Promise<ParseResult<Base['_output']>>;
    }
  };
}

/**
 * External type of what `.when()` instances look like — decoupled from the factory class's own
 * generics (same convention as `IntersectionSchema<A, B>` in `./intersection`).
 */
export type WhenSchema<Base extends AnySchema> = SchemaBase<Base['_output'], Base['_input']>;
