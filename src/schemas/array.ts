import type { Schema as SchemaBase, AnySchema } from '../core/schema';
import { INVALID } from '../core/types';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';
import { describeReceivedType } from '../core/types';
import * as v from '../validators/array';

/** Factory producing the `ArraySchema` class, parameterized over the (possibly rolled-up) base
 * `Schema` class — see `schema.ts`'s module-scope `ArraySchemaClass` for why. The resulting class
 * validates `Array.isArray(input)` and every element against `item`, the array's declared
 * element schema. */
export function createArraySchema(SchemaClass: typeof SchemaBase) {
  return class ArraySchema<T extends AnySchema> extends (SchemaClass as any) {
    constructor(public item: T) {
      super();
      (this as any)._hasAsyncFlag = item._hasAsync;
    }

    // See src/schemas/string.ts's `_parse()` comment for why a Promise can legitimately flow
    // through this sync-declared return type — cast at each return site, same convention as
    // every other schema in the codebase.
    _parse(input: unknown, ctx: ParseContext): ParseResult<T['_output'][]> {
      if (!Array.isArray(input)) {
        ctx.addIssue({ code: 'invalid_type', params: { expected: 'array', received: describeReceivedType(input) } });
        return INVALID;
      }
      const output: T['_output'][] = [];
      let anyInvalid = false;
      for (let i = 0; i < input.length; i++) {
        ctx.path.push(i);
        let result: ParseResult<unknown> | Promise<ParseResult<unknown>>;
        try {
          result = this.item._parse(input[i], ctx) as ParseResult<unknown> | Promise<ParseResult<unknown>>;
        } catch (e) {
          // Restores the pre-4944a7c guarantee: a synchronous throw (e.g. a native `RangeError`
          // from deep non-`lazy()` recursion, caught by `Schema._invokeParse()`) must still pop
          // this segment on its way out, same as the old `withPathSegment`'s `finally` did.
          ctx.path.pop();
          throw e;
        }
        // By the time `_parse()` is reached with a Promise-returning item, the caller is
        // guaranteed to be `.parseAsync()`/`.safeParseAsync()` — see object.ts's `_parse()`
        // comment for the full rationale (same reasoning applies to every container schema).
        //
        // Deliberately NOT popped here when it's a Promise (bug fix — see stress-test-report.md
        // "nested container async path corruption"): see object.ts's matching comment for the
        // full explanation. `i` is popped once, by `finishItemsAsync()` below, exactly when this
        // item's async work settles — not here, where it would steal a segment belonging to a
        // still-in-flight nested container (e.g. an object field inside this array item).
        if (result instanceof Promise) {
          return this.finishItemsAsync({ input, startIdx: i, pendingFirst: result, output, anyInvalid }, ctx) as unknown as ParseResult<T['_output'][]>;
        }
        ctx.path.pop();
        if (result.status === 'invalid') { anyInvalid = true; if (ctx.criteriaMode === 'firstError') break; }
        else output.push(result.value as T['_output']);
      }
      if (anyInvalid) return INVALID;
      // Runs `.refine()`/`.superRefine()`/`.check()` via the shared base helper instead of a
      // hand-rolled loop — honors `criteriaMode: 'firstError'` and supports async checks (see
      // post-ship audit fix 1).
      return (this as any).runOwnChecks(output, ctx);
    }

    /**
     * Async continuation of the item loop, entered the moment an item's `_parse()` returns a
     * Promise. Processes the remaining items SEQUENTIALLY (not `Promise.all`) — `ctx.path` is a
     * single mutable stack shared by the whole parse call; the sync loop above deliberately
     * leaves the first async item's segment pushed (see the bug-fix comment at that call site)
     * instead of popping it the moment `_parse()` returns, so it's still correct even if `item`
     * is itself a container that bridges to its own async continuation before settling. Awaiting
     * items one at a time, popping each segment only once its own `await` settles, keeps
     * `ctx.addIssue()` reporting the correct index for async failures at any nesting depth.
     *
     * Not `private` — this class is returned as an anonymous class expression from the factory
     * above, and TS4094 forbids `private`/`protected` members on class expressions once
     * rollup-plugin-dts inlines it (same constraint noted throughout `core/schema.ts`).
     */
    async finishItemsAsync(
      state: { input: unknown[]; startIdx: number; pendingFirst: Promise<ParseResult<unknown>>; output: T['_output'][]; anyInvalid: boolean },
      ctx: ParseContext,
    ): Promise<ParseResult<T['_output'][]>> {
      const { input, startIdx, pendingFirst, output } = state;
      let anyInvalid = state.anyInvalid;
      for (let i = startIdx; i < input.length; i++) {
        // `startIdx`'s segment is already on `ctx.path` (pushed by the sync loop above and
        // deliberately left there) — pushing it again here would double-push.
        if (i !== startIdx) ctx.path.push(i);
        let result: ParseResult<unknown>;
        try {
          const raw = i === startIdx ? pendingFirst : this.item._parse(input[i], ctx);
          result = raw instanceof Promise ? await raw : raw;
        } finally {
          ctx.path.pop();
        }
        if (result.status === 'invalid') { anyInvalid = true; if (ctx.criteriaMode === 'firstError') break; }
        else output.push(result.value as T['_output']);
      }
      if (anyInvalid) return INVALID;
      return (this as any).runOwnChecks(output, ctx);
    }

    /** Fails if `array.length < n` (inclusive lower bound — `length === n` passes). */
    arrayMinLength(n: number, msg?: string) { return (this as any)._check('arrayMinLength', (val: unknown) => v.validateArrayMinLength(val, n), msg, { n }); }
    /** Fails if `array.length > n` (inclusive upper bound — `length === n` passes). */
    arrayMaxLength(n: number, msg?: string) { return (this as any)._check('arrayMaxLength', (val: unknown) => v.validateArrayMaxLength(val, n), msg, { n }); }
    /** Fails unless `array.length === n` exactly. */
    arrayExactLength(n: number, msg?: string) { return (this as any)._check('arrayExactLength', (val: unknown) => v.validateArrayExactLength(val, n), msg, { n }); }
    /** Fails if any two elements produce the same `JSON.stringify(...)` key (not a true deep-equal —
     * inherits a pre-existing v3 quirk around `NaN`/`null` handling, see `validators/array.ts`). */
    arrayUnique(msg?: string) { return (this as any)._check('arrayUnique', v.validateArrayUnique, msg); }
    /** Fails unless `array.includes(needle)` (SameValueZero equality — reference equality for
     * objects/arrays, not deep-equal). */
    arrayContains(needle: unknown, msg?: string) { return (this as any)._check('arrayContains', (val: unknown) => v.validateArrayContains(val, needle), msg, { needle }); }

    /**
     * @alias Thin convenience alias for `.arrayMinLength()` — same inclusive-length semantics
     * (`array.length >= n`). Provided for developers coming from Zod (`z.array().min()`); the
     * canonical, documented method on this library is `.arrayMinLength()`. Error codes, i18n
     * messages, and `.check()` registry lookups all use the canonical name — this alias exists
     * purely for chaining ergonomics.
     */
    min(n: number, msg?: string) { return this.arrayMinLength(n, msg); }

    /**
     * @alias Thin convenience alias for `.arrayMaxLength()` — same inclusive-length semantics
     * (`array.length <= n`). Provided for developers coming from Zod (`z.array().max()`); the
     * canonical, documented method on this library is `.arrayMaxLength()`. Error codes, i18n
     * messages, and `.check()` registry lookups all use the canonical name — this alias exists
     * purely for chaining ergonomics.
     */
    max(n: number, msg?: string) { return this.arrayMaxLength(n, msg); }

    /**
     * @alias Thin convenience alias for `.arrayExactLength()` — same exact-length semantics
     * (`array.length === n`). Provided for developers coming from Zod (`z.array().length()`); the
     * canonical, documented method on this library is `.arrayExactLength()`. Error codes, i18n
     * messages, and `.check()` registry lookups all use the canonical name — this alias exists
     * purely for chaining ergonomics.
     */
    length(n: number, msg?: string) { return this.arrayExactLength(n, msg); }
  };
}

/**
 * External type of what `array()`/`createArraySchema(...)` instances look like — decoupled from
 * the factory class's own generics (same convention as `OptionalSchemaType` in
 * `../modifiers/optional`).
 */
export type ArraySchema<T extends AnySchema> = SchemaBase<T['_output'][], T['_output'][]> & {
  arrayMinLength(n: number, msg?: string): ArraySchema<T>;
  arrayMaxLength(n: number, msg?: string): ArraySchema<T>;
  arrayExactLength(n: number, msg?: string): ArraySchema<T>;
  arrayUnique(msg?: string): ArraySchema<T>;
  arrayContains(needle: unknown, msg?: string): ArraySchema<T>;
  min(n: number, msg?: string): ArraySchema<T>;
  max(n: number, msg?: string): ArraySchema<T>;
  length(n: number, msg?: string): ArraySchema<T>;
};

/**
 * Creates a schema validating an array whose every element matches `item`.
 *
 * Standalone factory — `array(item)` is just `item.array()`; both forms exist so chains read
 * either as `vv.array(vv.string())` or `vv.string().array()`.
 *
 * @example
 * ```ts
 * const tags = vv.array(vv.string()); // string[]
 * tags.parse(['a', 'b']); // ['a', 'b']
 * ```
 */
export function array<T extends AnySchema>(item: T): ArraySchema<T> {
  return (item as unknown as { array(): ArraySchema<T> }).array();
}
