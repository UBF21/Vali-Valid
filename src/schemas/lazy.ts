import { Schema } from '../core/schema';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';

/**
 * Wraps a schema getter so it is resolved lazily on each parse — enables recursive schemas
 * (a schema referencing itself) without a circular reference at definition time. Not wired
 * onto `Schema.prototype`: unlike `.and()`/`.or()`, nothing else needs to construct this from
 * inside `core/schema.ts`, so there is no circular-import concern and no factory function.
 */
export class LazySchema<S extends Schema<any, any>> extends Schema<S['_output'], S['_input']> {
  constructor(private getter: () => S) {
    super();
  }

  _parse(input: unknown, ctx: ParseContext): ParseResult<S['_output']> {
    const resolved = this.getter();
    this._hasAsyncFlag = resolved._hasAsync;
    const result = resolved._parse(input, ctx);
    if (result instanceof Promise) {
      throw new Error('[vali-valid] Async lazy schema in a sync parse — use parseAsync().');
    }
    return result as ParseResult<S['_output']>;
  }
}

export function lazy<S extends Schema<any, any>>(getter: () => S): LazySchema<S> {
  return new LazySchema(getter);
}
