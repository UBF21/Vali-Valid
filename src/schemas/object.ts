import { Schema } from '../core/schema';
import { valid, INVALID } from '../core/types';
import { withPathSegment } from '../core/context';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';

// `unknown` (not `any`) in the Output position — `Schema<any, any>` breaks structural
// assignability for every concrete schema subclass due to variance in the base class's
// generic `this`-returning methods (e.g. `readonly()`); `unknown` avoids that footgun.
export type Shape = Record<string, Schema<unknown, any>>;
type InferShapeOutput<S extends Shape> = { [K in keyof S]: S[K]['_output'] };

type UnknownKeyMode = 'strip' | 'strict' | 'passthrough';

export class ObjectSchema<S extends Shape> extends Schema<InferShapeOutput<S>> {
  private _unknownKeys: UnknownKeyMode = 'strip';
  private _catchallSchema: Schema<unknown, any> | undefined;

  // Deviation from brief (decided during planning): `protected`, not `private` — Task 16
  // (pick/omit/extend/merge), Task 19 (discriminatedUnion array form) and Task 27
  // (FormController) all need cross-instance, same-class access to `shape`.
  constructor(protected shape: S) {
    super();
    this._hasAsyncFlag = Object.values(shape).some((s) => s._hasAsync);
  }

  _parse(input: unknown, ctx: ParseContext): ParseResult<InferShapeOutput<S>> {
    if (typeof input !== 'object' || input === null || Array.isArray(input)) {
      ctx.addIssue({ code: 'invalid_type', message: 'Expected an object' });
      return INVALID;
    }
    const record = input as Record<string, unknown>;
    const output: Record<string, unknown> = {};
    const priorParent = ctx.parent;
    ctx.parent = record;

    let anyInvalid = false;
    for (const key of Object.keys(this.shape)) {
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

    const knownKeys = new Set(Object.keys(this.shape));
    const unknownKeys = Object.keys(record).filter((k) => !knownKeys.has(k));
    if (unknownKeys.length > 0) {
      if (this._unknownKeys === 'strict') {
        ctx.addIssue({ code: 'unrecognizedKeys', message: `Unrecognized key(s): ${unknownKeys.join(', ')}`, params: { keys: unknownKeys } });
        anyInvalid = true;
      } else if (this._unknownKeys === 'passthrough') {
        for (const k of unknownKeys) output[k] = record[k];
      } else if (this._catchallSchema) {
        for (const k of unknownKeys) {
          const r = withPathSegment(ctx, k, () => this._catchallSchema!._parse(record[k], ctx));
          if (r.status === 'invalid') anyInvalid = true; else output[k] = (r as any).value;
        }
      }
      // 'strip' (default): unknown keys are silently dropped.
    }

    ctx.parent = priorParent;
    return anyInvalid ? INVALID : valid(output as InferShapeOutput<S>);
  }

  strict(): this { this._unknownKeys = 'strict'; return this; }
  passthrough(): this { this._unknownKeys = 'passthrough'; return this; }
  catchall(schema: Schema<unknown, any>): this { this._catchallSchema = schema; return this; }
}

export function object<S extends Shape>(shape: S): ObjectSchema<S> {
  return new ObjectSchema(shape);
}
