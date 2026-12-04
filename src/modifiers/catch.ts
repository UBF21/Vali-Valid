import { valid, hasBlockingIssues, isAsyncFunction } from '../core/types';
import { createRootContext } from '../core/context';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';
import type { Schema as SchemaBase } from '../core/schema';

/** Factory producing the `CatchSchema` class — see `Schema.catch()`'s doc for the full
 * fallback-vs-default semantics. The resulting class parses with `inner` in an isolated sub-context
 * so inner failures never leak into the parent's issue list; only the fallback (or a real success)
 * does. */
export function createCatchSchema(SchemaClass: typeof SchemaBase) {
  return class CatchSchema<S extends SchemaBase<any, any>> extends (SchemaClass as any) {
    constructor(public inner: S, public fallback: S['_output'] | (() => S['_output'])) {
      super();
      // Post-review fix — same gap already fixed in default.ts:28 for `.default()`'s factory,
      // missed here: an async `fallback` factory makes `resolveFallback()` return a Promise, but
      // `_hasAsyncFlag` never accounted for it (only `inner._hasAsync`). A sync `.parse()` on a
      // schema whose inner validation actually fails — the one case `.catch()` exists for — would
      // throw "Async result from a sync parse" instead of gracefully using the fallback.
      (this as any)._hasAsyncFlag = inner._hasAsync || isAsyncFunction(fallback);
    }
    // See post-ship audit fix 2 — must run `.refine()`/`.superRefine()`/`.check()` added to THIS
    // wrapper. Checks run against the FINAL value (fallback included, same reasoning as
    // default.ts) and report through the OUTER `ctx`, never `subCtx` (whose issues are discarded
    // once a fallback is substituted).
    _parse(input: unknown, ctx: ParseContext): ParseResult<any> | Promise<ParseResult<any>> {
      // catch() isolates failures into its own sub-context so inner issues never
      // leak into the parent's issue list — only the fallback (or success) does.
      const subCtx = createRootContext(input, { ruleSets: ctx.ruleSets });
      // BUG FIX (round-3 stress test): a `fallback` factory function may itself be `async` (it
      // is a reasonable thing to try — e.g. resolving the fallback from a cache/default-config
      // lookup). Previously this wrapped whatever the factory returned in `valid(...)`
      // unconditionally, so an async factory's return value (an unresolved `Promise`, not the
      // string/number/etc. it resolves to) leaked straight through as the "valid" data — a
      // silent wrong-type success, not a clean error. Detecting `instanceof Promise` and
      // awaiting it mirrors the same convention used for every other user callback in this
      // codebase (transform.ts, default.ts's inner value, etc.).
      const resolveFallback = (): ParseResult<any> | Promise<ParseResult<any>> => {
        const value: unknown = typeof this.fallback === 'function' ? (this.fallback as () => S['_output'])() : this.fallback;
        return value instanceof Promise ? value.then((resolved: unknown) => valid(resolved)) : valid(value);
      };
      const finish = (outcome: ParseResult<any>) => (this as any).runOwnChecks((outcome as any).value, ctx);
      const applyFallback = (): ParseResult<any> | Promise<ParseResult<any>> => {
        const fb = resolveFallback();
        return fb instanceof Promise ? fb.then(finish) : finish(fb);
      };
      const decide = (r: ParseResult<any>) => {
        if (r.status === 'invalid' || hasBlockingIssues(subCtx.issues)) return applyFallback();
        return finish(r);
      };
      // Root-cause fix (round-2 stress test, Part C): a rejected inner Promise (e.g. an async
      // `.check()`/`superRefine()` that THROWS rather than reporting a normal `invalid` status —
      // a JS exception, not a validation failure) previously propagated straight out of
      // `.catch()` uncaught, contradicting this method's own doc ("if parsing fails for ANY
      // reason, `fallback` is substituted"). `.then(decide, onRejected)`'s second arg treats a
      // rejection the same as a structural `invalid` result: substitute the fallback instead of
      // letting the rejection escape.
      const onRejected = () => applyFallback();
      // The inner schema's `_parse()` may return a Promise (async checks) — see post-ship audit
      // fix 4. Reading `result.status` on an unresolved Promise is always falsy, so this must
      // branch on `result instanceof Promise` BEFORE deciding fallback-vs-passthrough.
      //
      // Round-11 stress test fix: this call itself must be in a try/catch — a SYNCHRONOUS throw
      // from `inner._parse()` (e.g. a sync `.refine(fn)` whose `fn` throws instead of returning
      // `false`) previously escaped uncaught, the same defect round-2 already fixed for the async
      // (rejected-Promise) case above but missed for the plain synchronous one. `onRejected()`'s
      // fallback substitution is reused here for parity.
      let result: ParseResult<any> | Promise<ParseResult<any>>;
      try {
        result = this.inner._parse(input, subCtx);
      } catch {
        return applyFallback();
      }
      return result instanceof Promise ? result.then(decide, onRejected) : decide(result);
    }
  };
}

/** Instance type produced by `createCatchSchema()` — internal plumbing, see `CatchSchemaType` below for the public-facing type. */
export type CatchSchema<S extends SchemaBase<any, any>> = InstanceType<ReturnType<typeof createCatchSchema>>;

/** External type of what catch() returns — neither input nor output type changes. */
export type CatchSchemaType<S extends SchemaBase<any, any>> = SchemaBase<S['_output'], S['_input']>;
