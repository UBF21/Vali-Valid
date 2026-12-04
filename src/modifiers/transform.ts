import { INVALID, ABORT } from '../core/types';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';
import type { Schema as SchemaBase } from '../core/schema';

/** Callback passed to `.transform()`: receives the inner schema's successfully-parsed value (and
 * the current `ParseContext`, for reporting issues via `ctx.addIssue` if needed) and returns the
 * new output value — or the `ABORT` sentinel to signal failure without a value. May return a
 * `Promise` even if the schema is otherwise sync; see `TransformSchema._applyTransform` for the
 * per-call (not per-instance) handling of that case. */
export type TransformFn<I, O> = (value: I, ctx: ParseContext) => O | typeof ABORT | Promise<O | typeof ABORT>;

/** Factory producing the `TransformSchema` class. The resulting class runs `inner`'s parse first;
 * only on success does it call `fn` to produce the new, possibly differently-typed output. */
export function createTransformSchema(SchemaClass: typeof SchemaBase) {
  return class TransformSchema<S extends SchemaBase<any, any>, O> extends (SchemaClass as any) {
    constructor(public inner: S, public fn: TransformFn<S['_output'], O>) {
      super();
      (this as any)._hasAsyncFlag = inner._hasAsync;
    }
    _parse(input: unknown, ctx: ParseContext): ParseResult<O> | Promise<ParseResult<O>> {
      const innerResult = this.inner._parse(input, ctx);
      if (innerResult instanceof Promise) {
        return innerResult.then((r: ParseResult<S['_output']>) => this._applyTransform(r, ctx));
      }
      return this._applyTransform(innerResult, ctx);
    }
    _applyTransform(innerResult: ParseResult<S['_output']>, ctx: ParseContext): ParseResult<O> | Promise<ParseResult<O>> {
      if (innerResult.status === 'invalid') return INVALID;
      const out = this.fn(innerResult.value, ctx);
      // BUG FIX (round-3 stress test): must run `.refine()`/`.superRefine()`/`.check()` chained
      // onto THIS transform wrapper (via the shared `runOwnChecks()` helper — same convention as
      // every other modifier: optional/nullable/nullish/default/catch). Previously this method
      // returned `valid(out)`/`valid(resolved)` directly, which skipped `this._checks` entirely —
      // any check chained after `.transform(...)` was silently never invoked, for both sync and
      // async transform fns alike.
      const applyOwn = (resolved: O | typeof ABORT) =>
        resolved === ABORT ? INVALID : (this as any).runOwnChecks(resolved as O, ctx);
      if (out instanceof Promise) {
        // See post-ship audit fix 2 — do NOT set `this._hasAsyncFlag = true` here. A
        // conditionally-async transform fn (sync for some inputs, async for others) would
        // permanently poison the schema INSTANCE on the first call that happened to go async,
        // making every later sync `.parse()` call throw even for inputs that never touch the
        // async branch. `Schema.parse()`/`safeParse()`'s existing `result instanceof Promise`
        // guard (schema.ts) already converts THIS call's unexpected Promise into a clear error
        // without mutating any instance-level state.
        return out.then((resolved) => {
          const r = applyOwn(resolved);
          return r instanceof Promise ? r : (r as ParseResult<O>);
        });
      }
      return applyOwn(out);
    }
  };
}

/** Instance type produced by `createTransformSchema()` — internal plumbing, see the sibling `*Type` export below for the public-facing type. */
export type TransformSchema<S extends SchemaBase<any, any>, O> = InstanceType<ReturnType<typeof createTransformSchema>>;

/** External type of what transform() returns — output becomes U, input stays the source's input. */
export type TransformSchemaType<S extends SchemaBase<any, any>, U> = SchemaBase<U, S['_input']>;
