import { Schema } from '../core/schema';
import { INVALID, describeReceivedType } from '../core/types';
import { withPathSegment } from '../core/context';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';
import { validateDateAfter, validateDateBefore } from '../validators/date';

// `unknown` (not `any`) in the Output position — `Schema<any, any>` breaks structural
// assignability for every concrete schema subclass due to variance in the base class's
// generic `this`-returning methods (e.g. `readonly()`); `unknown` avoids that footgun.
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

// Keys that would otherwise let attacker-controlled input set the returned object's own
// prototype via bracket assignment (`output[k] = ...`) — dropped silently, same treatment
// as a 'strip'-mode unknown key. Exported so other modules doing their own unguarded key
// lookups (e.g. discriminated-union.ts) reuse the same set instead of redefining it.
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

  constructor(protected shape: S) {
    super();
    this._hasAsyncFlag = Object.values(shape).some((s) => s._hasAsync);
    this._shapeKeys = Object.keys(shape);
  }

  _parse(input: unknown, ctx: ParseContext): ParseResult<InferShapeOutput<S>> {
    if (typeof input !== 'object' || input === null || Array.isArray(input)) {
      ctx.addIssue({ code: 'invalid_type', params: { expected: 'object', received: describeReceivedType(input) } });
      return INVALID;
    }
    const record = input as Record<string, unknown>;
    const output: Record<string, unknown> = {};
    const priorParent = ctx.parent;
    ctx.parent = record;

    let anyInvalid = false;
    for (const key of this._shapeKeys) {
      const fieldSchema = this.shape[key];
      const fieldResult = withPathSegment(ctx, key, () => fieldSchema._parse(record[key], ctx));
      if (fieldResult instanceof Promise) {
        throw new Error('[vali-valid] Async field in a sync object parse — use parseAsync().');
      }
      if (fieldResult.status === 'invalid') {
        anyInvalid = true;
      } else {
        output[key] = fieldResult.value;
      }
      if (ctx.criteriaMode === 'firstError' && anyInvalid) break;
    }

    // 'strip' (default) with no catchall never does anything with unknown keys other than
    // drop them — which is already the outcome of just not copying them into `output`. Skip
    // the Set allocation + two `Object.keys`/filter passes entirely for that overwhelmingly
    // common case. Perf-fix (post-ship audit): +28-30% throughput, behavior-identical.
    if (this._unknownKeys !== 'strip' || this._catchallSchema) {
      const knownKeys = new Set(this._shapeKeys);
      const unknownKeys = Object.keys(record).filter((k) => !knownKeys.has(k));
      if (unknownKeys.length > 0) {
        if (this._unknownKeys === 'strict') {
          ctx.addIssue({ code: 'unrecognizedKeys', params: { keys: unknownKeys } });
          anyInvalid = true;
        } else if (this._unknownKeys === 'passthrough') {
          for (const k of unknownKeys) { if (!UNSAFE_KEYS.has(k)) output[k] = record[k]; }
        } else if (this._catchallSchema) {
          for (const k of unknownKeys) {
            if (UNSAFE_KEYS.has(k)) continue;
            const r = withPathSegment(ctx, k, () => this._catchallSchema!._parse(record[k], ctx));
            if (r instanceof Promise) {
              throw new Error('[vali-valid] Async field in a sync object parse — use parseAsync().');
            }
            if (r.status === 'invalid') anyInvalid = true; else output[k] = (r as any).value;
          }
        }
        // 'strip' (default): unknown keys are silently dropped.
      }
    }

    ctx.parent = priorParent;
    if (anyInvalid) return INVALID;
    // See src/schemas/string.ts's `_parse()` comment for why a Promise can legitimately flow
    // through this sync-declared return type: `parseAsync()`/`safeParseAsync()` already await it.
    return this.runOwnChecks(output as InferShapeOutput<S>, ctx) as ParseResult<InferShapeOutput<S>>;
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
        ctx.addIssue({ code: 'dateAfterField', path: [String(field)], message: msg, params: { field: String(refField) } });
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
        ctx.addIssue({ code: 'dateBeforeField', path: [String(field)], message: msg, params: { field: String(refField) } });
      }
    });
  }
}

export function object<S extends Shape>(shape: S): ObjectSchema<S> {
  return new ObjectSchema(shape);
}
