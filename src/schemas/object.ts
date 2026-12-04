import { Schema } from '../core/schema';
import { INVALID, describeReceivedType } from '../core/types';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';
import { validateDateAfter, validateDateBefore } from '../validators/date';
import { getDisplayNameResolver } from '../i18n/index';

/** The per-field schema map every `object()` call takes. `unknown` (not `any`) in the Output
 * position — `Schema<any, any>` breaks structural assignability for every concrete schema
 * subclass due to variance in the base class's generic `this`-returning methods (e.g.
 * `readonly()`); `unknown` avoids that footgun. */
export type Shape = Record<string, Schema<unknown, any>>;
type OptionalKeys<S extends Shape> = { [K in keyof S]: undefined extends S[K]['_input'] ? K : never }[keyof S];
type RequiredKeys<S extends Shape> = { [K in keyof S]: undefined extends S[K]['_input'] ? never : K }[keyof S];
type MergedShapeOutput<S extends Shape> =
  { [K in RequiredKeys<S>]: S[K]['_output'] } &
  { [K in OptionalKeys<S>]?: S[K]['_output'] };
// Flattens the intersection into a single object type. Without this, `expectTypeOf<T>()`
// (the zero-arg form) mis-resolves its overload for a bare `{ a } & { b? }` intersection and
// reports a bogus "Expected 1 arguments, but got 0" at every call site — flattening sidesteps
// that `expect-type`/TS quirk and also gives cleaner hover types.
type InferShapeOutput<S extends Shape> = { [K in keyof MergedShapeOutput<S>]: MergedShapeOutput<S>[K] };

type UnknownKeyMode = 'strip' | 'strict' | 'passthrough';

/** Mutable state threaded through a single `_parse()` call's field/catchall loops — bundled into
 * one object so every helper method below takes it as a single param regardless of how many
 * pieces of state the whole parse needs (see fix notes on the async continuation methods). */
interface ObjectParseState {
  output: Record<string, unknown>;
  anyInvalid: boolean;
  record: Record<string, unknown>;
  priorParent: unknown;
}

/** Keys that would otherwise let attacker-controlled input set the returned object's own
 * prototype via bracket assignment (`output[k] = ...`) — dropped silently, same treatment
 * as a 'strip'-mode unknown key. Exported so other modules doing their own unguarded key
 * lookups (e.g. discriminated-union.ts) reuse the same set instead of redefining it. */
export const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Schema for validating a plain object against a fixed `shape` of per-field schemas. By default
 * ('strip' mode) keys not present in `shape` are silently dropped from the output — use
 * `.strict()` to reject them instead, `.passthrough()` to keep them as-is, or `.catchall()` to
 * validate them against a schema.
 */
export class ObjectSchema<S extends Shape> extends Schema<InferShapeOutput<S>> {
  private _unknownKeys: UnknownKeyMode = 'strip';
  private _catchallSchema: Schema<unknown, any> | undefined;

  // Deviation from brief (decided during planning): `protected`, not `private` — Task 16
  // (pick/omit/extend/merge), Task 19 (discriminatedUnion array form) and Task 27
  // (FormController) all need cross-instance, same-class access to `shape`.
  // Cached once — `shape` is never mutated after construction (pick/omit/extend/merge/
  // partial/deepPartial all build a *new* ObjectSchema from a derived shape object rather
  // than mutating `this.shape`), so recomputing `Object.keys(this.shape)` on every `_parse()`
  // call (previously done twice: once for the field loop, once for unknown-key detection)
  // was pure waste. Perf-fix (post-ship audit).
  private readonly _shapeKeys: string[];

  constructor(public shape: S) {
    super();
    this._hasAsyncFlag = Object.values(shape).some((s) => s._hasAsync);
    this._shapeKeys = Object.keys(shape);
  }

  /** The unknown-keys mode ('strip'/'strict'/'passthrough'), for introspection (e.g. `toJSONSchema()`). */
  get unknownKeysMode(): UnknownKeyMode {
    return this._unknownKeys;
  }

  /** The `.catchall()` schema, if any, for introspection (e.g. `toJSONSchema()`). */
  get catchallSchema(): Schema<unknown, any> | undefined {
    return this._catchallSchema;
  }

  // Groups the per-`_parse()`-call mutable state so every helper below takes it as one param
  // instead of a long positional list — keeps each helper's signature small regardless of how
  // many pieces of state the whole parse needs to thread through.
  // See src/schemas/string.ts's `_parse()` comment for why a Promise can legitimately flow
  // through this sync-declared return type: `parseAsync()`/`safeParseAsync()` already await it.
  // The base class's abstract `_parse()` signature is intentionally not widened to
  // `| Promise<...>` — every schema in the codebase (leaf and container) follows this same
  // "lie about the type, cast at the return site" convention, so a container calling a field's
  // `_parse()` can't tell sync from async just from its TS type either, consistent with that.
  _parse(input: unknown, ctx: ParseContext): ParseResult<InferShapeOutput<S>> {
    if (typeof input !== 'object' || input === null || Array.isArray(input)) {
      ctx.addIssue({ code: 'invalid_type', params: { expected: 'object', received: describeReceivedType(input) } });
      return INVALID;
    }
    const record = input as Record<string, unknown>;
    const priorParent = ctx.parent;
    ctx.parent = record;
    const state: ObjectParseState = { output: {}, anyInvalid: false, record, priorParent };

    const keys = this._shapeKeys;
    for (let idx = 0; idx < keys.length; idx++) {
      const key = keys[idx];
      ctx.path.push(key);
      let fieldResult: ParseResult<unknown> | Promise<ParseResult<unknown>>;
      try {
        fieldResult = this.shape[key]._parse(record[key], ctx) as ParseResult<unknown> | Promise<ParseResult<unknown>>;
      } catch (e) {
        // Restores the pre-4944a7c guarantee: a synchronous throw must still pop this segment
        // on its way out, same as the old `withPathSegment`'s `finally` did.
        ctx.path.pop();
        throw e;
      }
      // By the time `_parse()` is reached with a Promise-returning field, the caller is
      // guaranteed to be `.parseAsync()`/`.safeParseAsync()` — `.parse()`/`.safeParse()` already
      // throw on `_hasAsync` before ever calling `_parse()` (see Schema.parse/safeParse). So it's
      // always safe to switch to the async tail below instead of throwing.
      //
      // Deliberately NOT popped here when it's a Promise (bug fix — see stress-test-report.md
      // "nested container async path corruption"): popping unconditionally the moment `_parse()`
      // *returns* (rather than when the underlying async work actually *settles*) is only correct
      // when this object is the outermost container. When this object is itself nested inside
      // another container (e.g. an array item) whose own wrapper is about to inspect THIS
      // Promise, an eager pop here would remove `key` from `ctx.path` while it's still the
      // logically-correct in-flight path — leaving the OUTER container's own index/key segment to
      // be popped by mistake instead once this field's promise is handed up. `key` is popped once,
      // by `finishFieldsAsync()` below, exactly when this specific field's async work settles.
      if (fieldResult instanceof Promise) {
        return this.finishFieldsAsync({ startIdx: idx, pendingFirst: fieldResult }, state, ctx) as unknown as ParseResult<InferShapeOutput<S>>;
      }
      ctx.path.pop();
      this.applyFieldResult(key, fieldResult, state);
      if (ctx.criteriaMode === 'firstError' && state.anyInvalid) break;
    }
    return this.finishUnknownKeys(state, ctx);
  }

  private applyFieldResult(key: string, result: ParseResult<unknown>, state: ObjectParseState): void {
    if (result.status === 'invalid') state.anyInvalid = true;
    else state.output[key] = result.value;
  }

  /**
   * Async continuation of the field loop in `_parse()`, entered the moment a field's `_parse()`
   * returns a Promise. Processes the remaining fields SEQUENTIALLY (not `Promise.all`) — `ctx.path`
   * is a single mutable stack shared by the whole parse call; the sync loop above deliberately
   * leaves the first async field's segment pushed (see the bug-fix comment at that call site)
   * instead of popping it the moment `_parse()` returns, so it's still correct even if the field
   * is itself a container that bridges to its own async continuation before settling (e.g. this
   * object nested inside an array item). Awaiting fields one at a time, popping each segment only
   * once its own `await` settles, keeps `ctx.addIssue()` reporting the correct path for async
   * failures at any nesting depth.
   */
  private async finishFieldsAsync(
    pending: { startIdx: number; pendingFirst: Promise<ParseResult<unknown>> },
    state: ObjectParseState,
    ctx: ParseContext,
  ): Promise<ParseResult<InferShapeOutput<S>>> {
    const { startIdx, pendingFirst } = pending;
    const keys = this._shapeKeys;
    for (let idx = startIdx; idx < keys.length; idx++) {
      const key = keys[idx];
      // `startIdx`'s segment is already on `ctx.path` (pushed by the sync loop above, and
      // deliberately left there — see the comment at that call site). Pushing it again here
      // would double-push; every other index pushes its own segment fresh.
      if (idx !== startIdx) ctx.path.push(key);
      let fieldResult: ParseResult<unknown>;
      try {
        const raw = idx === startIdx ? pendingFirst : this.shape[key]._parse(state.record[key], ctx);
        fieldResult = raw instanceof Promise ? await raw : raw;
      } finally {
        ctx.path.pop();
      }
      this.applyFieldResult(key, fieldResult, state);
      // See the nuance in the fix's design notes: once an async field has been seen, we no
      // longer try to cancel in-flight work on a sync failure — just keep collecting. A sync
      // failure here still short-circuits the *remaining* fields, matching the sync loop above.
      if (ctx.criteriaMode === 'firstError' && state.anyInvalid) break;
    }
    return this.finishUnknownKeys(state, ctx);
  }

  // 'strip' (default) with no catchall never does anything with unknown keys other than
  // drop them — which is already the outcome of just not copying them into `output`. Skip
  // the Set allocation + two `Object.keys`/filter passes entirely for that overwhelmingly
  // common case. Perf-fix (post-ship audit): +28-30% throughput, behavior-identical.
  private finishUnknownKeys(state: ObjectParseState, ctx: ParseContext): ParseResult<InferShapeOutput<S>> {
    if (this._unknownKeys === 'strip' && !this._catchallSchema) {
      return this.finalizeObject(state, ctx);
    }
    const knownKeys = new Set(this._shapeKeys);
    const unknownKeys = Object.keys(state.record).filter((k) => !knownKeys.has(k));
    if (unknownKeys.length === 0) {
      return this.finalizeObject(state, ctx);
    }
    if (this._unknownKeys === 'strict') {
      ctx.addIssue({ code: 'unrecognizedKeys', params: { keys: unknownKeys } });
      state.anyInvalid = true;
      return this.finalizeObject(state, ctx);
    }
    if (this._unknownKeys === 'passthrough') {
      for (const k of unknownKeys) { if (!UNSAFE_KEYS.has(k)) state.output[k] = state.record[k]; }
      return this.finalizeObject(state, ctx);
    }
    // 'strip' with a catchall schema is the only remaining case here.
    return this.applyCatchall({ unknownKeys, startIdx: 0 }, state, ctx);
  }

  private applyCatchall(
    bag: { unknownKeys: string[]; startIdx: number; pendingFirst?: Promise<ParseResult<unknown>> },
    state: ObjectParseState,
    ctx: ParseContext,
  ): ParseResult<InferShapeOutput<S>> {
    const { unknownKeys, startIdx, pendingFirst } = bag;
    for (let i = startIdx; i < unknownKeys.length; i++) {
      const k = unknownKeys[i];
      if (UNSAFE_KEYS.has(k)) continue;
      let r: ParseResult<unknown> | Promise<ParseResult<unknown>>;
      if (i === startIdx && pendingFirst !== undefined) {
        r = pendingFirst;
      } else {
        ctx.path.push(k);
        try {
          r = this._catchallSchema!._parse(state.record[k], ctx) as ParseResult<unknown> | Promise<ParseResult<unknown>>;
        } catch (e) {
          // Restores the pre-4944a7c guarantee: a synchronous throw must still pop this
          // segment on its way out, same as the old `withPathSegment`'s `finally` did.
          ctx.path.pop();
          throw e;
        }
        // Same rule as the field loop above: leave `k` pushed if this settles async — popped
        // once by `applyCatchallAsync()` when the promise actually settles, not here.
        if (!(r instanceof Promise)) ctx.path.pop();
      }
      if (r instanceof Promise) {
        return this.applyCatchallAsync({ unknownKeys, startIdx: i, pendingFirst: r }, state, ctx) as unknown as ParseResult<InferShapeOutput<S>>;
      }
      if (r.status === 'invalid') state.anyInvalid = true; else state.output[k] = r.value;
    }
    return this.finalizeObject(state, ctx);
  }

  /** Async continuation for an async `.catchall()` schema — same sequential-await rationale as
   * `finishFieldsAsync()` above. */
  private async applyCatchallAsync(
    bag: { unknownKeys: string[]; startIdx: number; pendingFirst: Promise<ParseResult<unknown>> },
    state: ObjectParseState,
    ctx: ParseContext,
  ): Promise<ParseResult<InferShapeOutput<S>>> {
    const { unknownKeys, startIdx, pendingFirst } = bag;
    for (let i = startIdx; i < unknownKeys.length; i++) {
      const k = unknownKeys[i];
      if (UNSAFE_KEYS.has(k)) continue;
      if (i !== startIdx) ctx.path.push(k);
      let r: ParseResult<unknown>;
      try {
        const raw = i === startIdx ? pendingFirst : this._catchallSchema!._parse(state.record[k], ctx);
        r = raw instanceof Promise ? await raw : raw;
      } finally {
        ctx.path.pop();
      }
      if (r.status === 'invalid') state.anyInvalid = true; else state.output[k] = r.value;
    }
    return this.finalizeObject(state, ctx);
  }

  private finalizeObject(state: ObjectParseState, ctx: ParseContext): ParseResult<InferShapeOutput<S>> {
    ctx.parent = state.priorParent;
    if (state.anyInvalid) return INVALID;
    return this.runOwnChecks(state.output as InferShapeOutput<S>, ctx) as ParseResult<InferShapeOutput<S>>;
  }

  /** Rejects the input (adds an `unrecognizedKeys` issue) if it has any key not in `shape`. */
  strict(): this { this._unknownKeys = 'strict'; return this; }
  /** Keeps unknown keys in the output as-is, unvalidated (except `__proto__`/`constructor`/
   * `prototype`, which are always dropped for safety). */
  passthrough(): this { this._unknownKeys = 'passthrough'; return this; }
  /** Validates every unknown key's value against `schema` instead of stripping/passing it through. */
  catchall(schema: Schema<unknown, any>): this {
    this._catchallSchema = schema;
    this._hasAsyncFlag = this._hasAsyncFlag || schema._hasAsync;
    return this;
  }

  // All six methods below construct a brand-new `ObjectSchema` instance from a derived shape.
  // `_checks` (populated by `.refine()`/`.superRefine()`/`.check()`), `_unknownKeys` (strict/
  // passthrough/strip mode) and `_catchallSchema` live on `this`, not on the shape, so a naive
  // `new ObjectSchema(newShape)` silently drops all three — see post-ship audit fix 3b. Copying
  // them onto the new instance is the fix. `_metaInfo` (describe/meta) is carried too, same
  // root cause, same one-line fix. Preserving all of them on all six methods for consistency:
  // pick/omit are a narrower view of the same object (mode/checks should still apply), and
  // extend/merge are additive (the base schema's mode/checks are reasonable to keep too).
  private cloneStateOnto<R extends ObjectSchema<any>>(next: R): R {
    next._checks = [...this._checks];
    next._unknownKeys = this._unknownKeys;
    next._catchallSchema = this._catchallSchema;
    next._metaInfo = { ...this._metaInfo };
    // `next`'s constructor already set `_hasAsyncFlag` from its (derived) shape. But the copied
    // `_checks` (an async `.refine()`/`.superRefine()`/`.check()` on the parent) and copied
    // `_catchallSchema` (an async catchall) also contribute asyncness and were NOT seen by that
    // constructor — OR them in. Recomputed from the actual copied state (not blindly inherited
    // from `this._hasAsyncFlag`) so pick/omit, which may drop the only async *field*, don't
    // over-report async when no async check/catchall survives the derivation.
    next._hasAsyncFlag =
      next._hasAsyncFlag || next._checks.some((c) => c.async) || (next._catchallSchema?._hasAsync ?? false);
    return next;
  }

  /** Returns a new `ObjectSchema` keeping only `keys` from `shape` (narrows the type; other
   * fields are entirely absent from both the schema and the output, not just unvalidated). */
  pick<K extends keyof S>(keys: K[]): ObjectSchema<Pick<S, K>> {
    const newShape = {} as Pick<S, K>;
    for (const k of keys) newShape[k] = this.shape[k];
    return this.cloneStateOnto(new ObjectSchema(newShape));
  }

  /** Returns a new `ObjectSchema` with `keys` removed from `shape` — the inverse of `.pick()`. */
  omit<K extends keyof S>(keys: K[]): ObjectSchema<Omit<S, K>> {
    const newShape = { ...this.shape } as Shape;
    for (const k of keys) delete newShape[k as string];
    return this.cloneStateOnto(new ObjectSchema(newShape as Omit<S, K>));
  }

  /** Returns a new `ObjectSchema` whose shape is `this.shape` plus `extension`'s fields;
   * on key collision, `extension`'s field schema wins. */
  extend<E extends Shape>(extension: E): ObjectSchema<S & E> {
    return this.cloneStateOnto(new ObjectSchema({ ...this.shape, ...extension } as S & E));
  }

  /** Returns a new `ObjectSchema` whose shape is the union of `this.shape` and `other`'s shape;
   * on key collision, `other`'s field schema wins. */
  merge<O extends Shape>(other: ObjectSchema<O>): ObjectSchema<S & O> {
    return this.cloneStateOnto(new ObjectSchema({ ...this.shape, ...other.shape } as S & O));
  }

  /** Returns a new `ObjectSchema` with every top-level field wrapped in `.optional()`. Does NOT
   * recurse into nested object fields — use `.deepPartial()` for that. */
  partial(): ObjectSchema<{ [K in keyof S]: ReturnType<S[K]['optional']> }> {
    const newShape = {} as Shape;
    for (const k of Object.keys(this.shape)) newShape[k] = this.shape[k].optional();
    return this.cloneStateOnto(new ObjectSchema(newShape)) as any;
  }

  /** Like `.partial()`, but recursive: any field that is itself an `ObjectSchema` is deep-partialed
   * before being made optional, so nested object fields become optional at every level too. Fields
   * that are arrays/unions/etc. of objects are NOT recursed into — only direct `ObjectSchema` fields. */
  deepPartial(): ObjectSchema<any> {
    const newShape = {} as Shape;
    for (const k of Object.keys(this.shape)) {
      const field = this.shape[k];
      newShape[k] = field instanceof ObjectSchema ? field.deepPartial().optional() : field.optional();
    }
    return this.cloneStateOnto(new ObjectSchema(newShape));
  }

  /**
   * Convenience cross-field check: fails unless `data[field]` is a `Date` strictly after
   * `data[refField]`. Sugar over `.superRefine()` using the existing `validateDateAfter`
   * predicate — equivalent to writing the superRefine yourself, just less boilerplate for this
   * common case.
   *
   * By the time this runs, `data` is the FINAL parsed/coerced object (`_parse()` only reaches
   * `runOwnChecks()`, which is what `.superRefine()` registers into, after every field's own
   * schema has already succeeded) — so a field declared `date()`/`coerce.date()` in `shape` is
   * guaranteed to already be a real `Date` here. The `instanceof Date` guard below is therefore
   * only defensive against two legitimate non-error cases, not against a parse-ordering bug:
   * (1) `field`/`refField` wasn't declared as a date schema at all (a schema-definition mistake,
   * not something this check should report), and (2) either field is `optional()` and the input
   * omitted it, so its value is `undefined` — that absence is the field's own concern, not this
   * cross-field comparison's, so the check is silently skipped rather than false-failing.
   */
  dateAfterField<K extends keyof S, R extends keyof S>(field: K, refField: R, msg?: string): this {
    return this.superRefine((data, ctx) => {
      const value = (data as any)[field];
      const ref = (data as any)[refField];
      if (!(value instanceof Date) || !(ref instanceof Date)) return;
      if (!validateDateAfter(value, ref)) {
        ctx.addIssue({ code: 'dateAfterField', path: [String(field)], message: msg, params: { field: getDisplayNameResolver()(String(refField)) } });
      }
    });
  }

  /** Like `.dateAfterField()`, but fails unless `data[field]` is strictly before `data[refField]`.
   * See `.dateAfterField()`'s JSDoc for the guard's rationale (same reasoning, reversed predicate). */
  dateBeforeField<K extends keyof S, R extends keyof S>(field: K, refField: R, msg?: string): this {
    return this.superRefine((data, ctx) => {
      const value = (data as any)[field];
      const ref = (data as any)[refField];
      if (!(value instanceof Date) || !(ref instanceof Date)) return;
      if (!validateDateBefore(value, ref)) {
        ctx.addIssue({ code: 'dateBeforeField', path: [String(field)], message: msg, params: { field: getDisplayNameResolver()(String(refField)) } });
      }
    });
  }
}

/**
 * Creates a schema validating a plain object against `shape` — see `ObjectSchema`'s class doc
 * for the full `strip`/`strict`/`passthrough`/`catchall` unknown-key semantics.
 *
 * @example
 * ```ts
 * const User = vv.object({ name: vv.string(), age: vv.number().int() });
 * User.parse({ name: 'Alice', age: 30 });
 * ```
 */
export function object<S extends Shape>(shape: S): ObjectSchema<S> {
  return new ObjectSchema(shape);
}
