import { valid } from '../core/types';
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
      (this as any)._hasAsyncFlag = inner._hasAsync;
    }
    // See post-ship audit fix 2 — must run `.refine()`/`.superRefine()`/`.check()` added to THIS
    // wrapper. Checks run against the FINAL value (fallback included, same reasoning as
    // default.ts) and report through the OUTER `ctx`, never `subCtx` (whose issues are discarded
    // once a fallback is substituted).
    _parse(input: unknown, ctx: ParseContext): ParseResult<any> | Promise<ParseResult<any>> {
      // catch() isolates failures into its own sub-context so inner issues never
      // leak into the parent's issue list — only the fallback (or success) does.
      const subCtx = createRootContext(input);
      const resolveFallback = (): any => {
        const value = typeof this.fallback === 'function' ? (this.fallback as () => S['_output'])() : this.fallback;
        return valid(value);
      };
      // The inner schema's `_parse()` may return a Promise (async checks) — see post-ship audit
      // fix 4. Reading `result.status` on an unresolved Promise is always falsy, so this must
      // branch on `result instanceof Promise` BEFORE deciding fallback-vs-passthrough.
      const result = this.inner._parse(input, subCtx);
      const decide = (r: ParseResult<any>) => {
        const outcome = r.status === 'invalid' || subCtx.issues.length > 0 ? resolveFallback() : r;
        return (this as any).runOwnChecks((outcome as any).value, ctx);
      };
      // Root-cause fix (round-2 stress test, Part C): a rejected inner Promise (e.g. an async
      // `.check()`/`superRefine()` that THROWS rather than reporting a normal `invalid` status —
      // a JS exception, not a validation failure) previously propagated straight out of
      // `.catch()` uncaught, contradicting this method's own doc ("if parsing fails for ANY
      // reason, `fallback` is substituted"). `.then(decide, onRejected)`'s second arg treats a
      // rejection the same as a structural `invalid` result: substitute the fallback instead of
      // letting the rejection escape.
      const onRejected = () => (this as any).runOwnChecks((resolveFallback() as any).value, ctx);
      return result instanceof Promise ? result.then(decide, onRejected) : decide(result);
    }
  };
}

export type CatchSchema<S extends SchemaBase<any, any>> = InstanceType<ReturnType<typeof createCatchSchema>>;

/** External type of what catch() returns — neither input nor output type changes. */
export type CatchSchemaType<S extends SchemaBase<any, any>> = SchemaBase<S['_output'], S['_input']>;
