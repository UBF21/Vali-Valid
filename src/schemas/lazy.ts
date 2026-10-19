import { Schema } from '../core/schema';
import { MAX_PARSE_DEPTH } from '../core/context';
import type { ParseContext } from '../core/context';
import { INVALID } from '../core/types';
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
    // Depth guard — see post-ship audit fix 3. Deeply-nested recursive input (the documented
    // use case for `lazy()`) would otherwise recurse unbounded and crash with an uncaught
    // RangeError before ever reaching `safeParse()`'s try/catch safety net.
    if (ctx.depth >= MAX_PARSE_DEPTH) {
      ctx.addIssue({ code: 'max_depth_exceeded', message: `Maximum recursion depth (${MAX_PARSE_DEPTH}) exceeded`, params: { maxDepth: MAX_PARSE_DEPTH } });
      return INVALID as ParseResult<S['_output']>;
    }
    const resolved = this.getter();
    this._hasAsyncFlag = resolved._hasAsync;
    ctx.depth++;
    let result: ParseResult<S['_output']> | Promise<ParseResult<S['_output']>>;
    try {
      result = resolved._parse(input, ctx);
    } catch (e) {
      ctx.depth--;
      throw e;
    }
    if (result instanceof Promise) {
      // Unlike the sync branch below, `depth` must NOT drop back here — the recursive work this
      // level represents is still outstanding until the Promise settles. Decrementing eagerly
      // (the old `finally`'s behavior) would under-count true recursion depth for any sibling
      // `lazy()` call made in a later synchronous tick of the same async chain while this branch
      // is still "in flight". Decrement only once settled, via `onSettled`/`onRejected` below.
      return result.then(
        (r) => this.onResolved(r, ctx),
        (e) => this.onRejected(e, ctx),
      ) as unknown as ParseResult<S['_output']>;
    }
    ctx.depth--;
    return this.onSettled(result, ctx);
  }

  private onResolved(result: ParseResult<S['_output']>, ctx: ParseContext): ParseResult<S['_output']> {
    ctx.depth--;
    return this.onSettled(result, ctx);
  }

  private onSettled(result: ParseResult<S['_output']>, ctx: ParseContext): ParseResult<S['_output']> {
    if (result.status === 'invalid') return result;
    // See post-ship audit fix 1 — this wrapper's own `.refine()`/`.superRefine()` must run too.
    return this.runOwnChecks(result.value, ctx) as unknown as ParseResult<S['_output']>;
  }

  private onRejected(e: unknown, ctx: ParseContext): never {
    ctx.depth--;
    throw e;
  }
}

export function lazy<S extends Schema<any, any>>(getter: () => S): LazySchema<S> {
  return new LazySchema(getter);
}
