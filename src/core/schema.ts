import { ValiValidError } from './error';
import { createRootContext } from './context';
import type { ParseContext } from './context';
import type { ParseResult, SafeParseResult, ParseOptions } from './types';
import { valid, INVALID } from './types';
import { runChecks, runChecksAsync } from './run-checks';
import { RULE_REGISTRY } from '../registry/rule-registry';
import { createOptionalSchema } from '../modifiers/optional';
import { createNullableSchema } from '../modifiers/nullable';
import { createNullishSchema } from '../modifiers/nullish';
import { createDefaultSchema } from '../modifiers/default';
import { createCatchSchema } from '../modifiers/catch';
import { createTransformSchema } from '../modifiers/transform';
import { createPipeSchema } from '../modifiers/pipe';
import { createArraySchema } from '../schemas/array';
import type { ArraySchema } from '../schemas/array';
import { createUnionSchema } from '../schemas/union';
import type { UnionSchema } from '../schemas/union';
import { createIntersectionSchema } from '../schemas/intersection';
import type { IntersectionSchema } from '../schemas/intersection';
import { createWhenSchema } from '../modifiers/when';
import type { WhenConfig, WhenSchema } from '../modifiers/when';
import type { OptionalSchemaType } from '../modifiers/optional';
import type { NullableSchemaType } from '../modifiers/nullable';
import type { NullishSchemaType } from '../modifiers/nullish';
import type { DefaultSchemaType } from '../modifiers/default';
import type { CatchSchemaType } from '../modifiers/catch';
import type { TransformFn, TransformSchemaType } from '../modifiers/transform';
import type { PipeSchemaType } from '../modifiers/pipe';

export type MessageArg = string | undefined;

export interface Check {
  code: string;
  validate: (value: any, ctx: ParseContext) => boolean | Promise<boolean>;
  msg?: string;
  params?: Record<string, unknown>;
  async?: boolean;
}

export abstract class Schema<Output = unknown, Input = Output> {
  declare readonly _output: Output;
  declare readonly _input: Input;

  /* public (not protected) — rollup-plugin-dts inlines Schema as an anonymous class expression
     when bundling multiple entries, and TS4094 forbids private/protected members on class
     expressions; see src/modifiers/optional.ts etc. for the same root cause. */
  _checks: Check[] = [];
  _metaInfo: { description?: string; data?: Record<string, unknown> } = {};
  _hasAsyncFlag = false;

  abstract _parse(input: unknown, ctx: ParseContext): ParseResult<Output>;

  /** Identity by default — overridden by codec nodes (future). Reserved hook, see spec §7.2. */
  _encode(value: Output): unknown {
    return value;
  }

  get _hasAsync(): boolean {
    return this._hasAsyncFlag;
  }

  _check(code: string, fn: (value: Output, ctx: ParseContext) => boolean, msg?: MessageArg, params?: Record<string, unknown>): this {
    this._checks.push({ code, validate: fn, msg, params });
    return this;
  }

  _checkAsync(code: string, fn: (value: Output, ctx: ParseContext) => Promise<boolean>, msg?: MessageArg, params?: Record<string, unknown>): this {
    this._checks.push({ code, validate: fn, msg, params, async: true });
    this._hasAsyncFlag = true;
    return this;
  }

  /**
   * Runs `this._checks` (populated by `.refine()`/`.superRefine()`/`.check()`) against an
   * already-structurally-valid `value`. Every container schema (object/array/union/etc.) MUST
   * call this at the end of a successful `_parse()` — it's the single choke point that makes
   * refine/superRefine actually run instead of silently no-op'ing (see post-ship audit fix 1).
   *
   * Public (not protected) for the same reason as `_checks`/`_metaInfo` above — rollup-plugin-dts
   * inlines `Schema` as an anonymous class expression when bundling multiple entries, and
   * TS4094 forbids private/protected members on class expressions.
   */
  runOwnChecks(value: Output, ctx: ParseContext): ParseResult<Output> | Promise<ParseResult<Output>> {
    if (this._checks.some((c) => c.async)) {
      return runChecksAsync(this._checks, value, ctx).then((ok) => (ok ? valid(value) : INVALID));
    }
    return runChecks(this._checks, value, ctx) ? valid(value) : INVALID;
  }

  /**
   * Registry escape hatch for custom validators registered via `registerValidator()`/
   * `registerValidatorAsync()`. Lives on the base class so every schema (not just string/number)
   * can use it (see post-ship audit fix 5).
   */
  check(name: string, ...args: unknown[]): this {
    const entry = RULE_REGISTRY.get(name);
    if (!entry) throw new Error(`[vali-valid] Unknown validator "${name}". Did you forget to call registerValidator()?`);
    if (entry.asyncFn) {
      return this._checkAsync(name, (val) => entry.asyncFn!(val as Output, ...args), undefined, { args });
    }
    return this._check(name, (val) => entry.fn!(val as Output, ...args), undefined, { args });
  }

  /**
   * Invokes `this._parse()`, converting an uncaught `RangeError` (stack overflow from a deeply
   * nested/recursive input — e.g. a `lazy()` schema past the depth guard, or a recursion shape
   * the guard doesn't instrument) into a normal invalid result instead of letting it propagate
   * out of `safeParse()`/`safeParseAsync()`, which must never throw. Only `RangeError` is
   * converted — other errors (programmer-error guards, etc.) still propagate. See post-ship
   * audit fix 3.
   */
  _invokeParse(input: unknown, ctx: ParseContext): ParseResult<Output> | Promise<ParseResult<Output>> {
    const onOverflow = (e: unknown): ParseResult<Output> => {
      if (e instanceof RangeError) {
        ctx.addIssue({ code: 'max_depth_exceeded', message: 'Maximum call stack size exceeded — input is too deeply nested' });
        return INVALID;
      }
      throw e;
    };
    try {
      const result = this._parse(input, ctx);
      return result instanceof Promise ? result.catch(onOverflow) : result;
    } catch (e) {
      return onOverflow(e);
    }
  }

  parse(input: unknown): Output {
    if (this._hasAsync) {
      throw new Error('[vali-valid] This schema has async rules; use parseAsync() instead.');
    }
    const ctx = createRootContext(input);
    const result = this._invokeParse(input, ctx);
    if (result instanceof Promise) {
      throw new Error('[vali-valid] Async result from a sync parse — use parseAsync().');
    }
    if (result.status === 'invalid' || ctx.issues.length > 0) {
      throw new ValiValidError(ctx.issues, input);
    }
    return (result as { status: 'valid'; value: Output }).value;
  }

  safeParse(input: unknown, options?: ParseOptions): SafeParseResult<Output> {
    if (this._hasAsync) {
      throw new Error('[vali-valid] This schema has async rules; use safeParseAsync() instead.');
    }
    const ctx = createRootContext(input, options);
    const result = this._invokeParse(input, ctx);
    if (result instanceof Promise) {
      throw new Error('[vali-valid] Async result from a sync parse — use safeParseAsync().');
    }
    if (result.status === 'invalid' || ctx.issues.length > 0) {
      return { success: false, error: new ValiValidError(ctx.issues, input) };
    }
    return { success: true, data: (result as { status: 'valid'; value: Output }).value };
  }

  async parseAsync(input: unknown): Promise<Output> {
    const ctx = createRootContext(input, undefined, true);
    const result = await this._invokeParse(input, ctx);
    if (result.status === 'invalid' || ctx.issues.length > 0) {
      throw new ValiValidError(ctx.issues, input);
    }
    return (result as { status: 'valid'; value: Output }).value;
  }

  async safeParseAsync(input: unknown, options?: ParseOptions): Promise<SafeParseResult<Output>> {
    const ctx = createRootContext(input, options, true);
    const result = await this._invokeParse(input, ctx);
    if (result.status === 'invalid' || ctx.issues.length > 0) {
      return { success: false, error: new ValiValidError(ctx.issues, input) };
    }
    return { success: true, data: (result as { status: 'valid'; value: Output }).value };
  }

  describe(text: string): this {
    this._metaInfo.description = text;
    return this;
  }

  meta(data: Record<string, unknown>): this {
    this._metaInfo.data = { ...this._metaInfo.data, ...data };
    return this;
  }

  optional(): OptionalSchemaType<this> {
    return new OptionalSchemaClass(this) as unknown as OptionalSchemaType<this>;
  }

  nullable(): NullableSchemaType<this> {
    return new NullableSchemaClass(this) as unknown as NullableSchemaType<this>;
  }

  nullish(): NullishSchemaType<this> {
    return new NullishSchemaClass(this) as unknown as NullishSchemaType<this>;
  }

  default(value: Output | (() => Output)): DefaultSchemaType<this> {
    return new DefaultSchemaClass(this, value) as unknown as DefaultSchemaType<this>;
  }

  catch(fallback: Output | (() => Output)): CatchSchemaType<this> {
    return new CatchSchemaClass(this, fallback) as unknown as CatchSchemaType<this>;
  }

  refine(fn: (value: Output) => boolean, msg?: MessageArg): this {
    return this._check('refine', (v) => fn(v), msg);
  }

  superRefine(fn: (value: Output, ctx: ParseContext) => void): this {
    this._checks.push({
      code: 'superRefine',
      validate: (v: Output, ctx: ParseContext) => {
        const before = ctx.issues.length;
        fn(v, ctx);
        return ctx.issues.length === before; // false ⇒ _parse's generic loop won't double-report; superRefine reports via ctx directly
      },
    });
    return this;
  }

  transform<U>(fn: TransformFn<Output, U>): TransformSchemaType<this, U> {
    return new TransformSchemaClass(this, fn) as unknown as TransformSchemaType<this, U>;
  }

  pipe<U>(target: Schema<U, any>): PipeSchemaType<this, Schema<U, any>> {
    return new PipeSchemaClass(this, target) as unknown as PipeSchemaType<this, Schema<U, any>>;
  }

  brand<B extends string>(): Schema<import('../modifiers/brand').Brand<Output, B>, Input> {
    return this as unknown as Schema<import('../modifiers/brand').Brand<Output, B>, Input>;
  }

  readonly(): Schema<Readonly<Output>, Input> {
    return this as unknown as Schema<Readonly<Output>, Input>;
  }

  array(): ArraySchema<this> {
    return new ArraySchemaClass(this) as unknown as ArraySchema<this>;
  }

  or<S extends AnySchema>(other: S): UnionSchema<[this, S]> {
    return new UnionSchemaClass([this, other]) as unknown as UnionSchema<[this, S]>;
  }

  and<S extends AnySchema>(other: S): IntersectionSchema<this, S> {
    return new IntersectionSchemaClass(this, other) as unknown as IntersectionSchema<this, S>;
  }

  when(fieldOrFields: string | string[], config: WhenConfig<this>): WhenSchema<this> {
    const fields = Array.isArray(fieldOrFields) ? fieldOrFields : [fieldOrFields];
    return new WhenSchemaClass(this, fields, config) as unknown as WhenSchema<this>;
  }
}

/**
 * Top-type bound for "any schema" in generic constraints (e.g. `T extends AnySchema`).
 * `Schema<any, any>` fails to type-check for concrete schema subclasses under this
 * project's strict tsconfig due to an upstream TS limitation with mapped-type returns
 * (e.g. `readonly()`'s `this`-typed return) — `Schema<unknown, any>` is the correct bound.
 */
export type AnySchema = Schema<unknown, any>;

// Create modifier classes at module scope to avoid circular imports
const OptionalSchemaClass = createOptionalSchema(Schema);
const NullableSchemaClass = createNullableSchema(Schema);
const NullishSchemaClass = createNullishSchema(Schema);
const DefaultSchemaClass = createDefaultSchema(Schema);
const CatchSchemaClass = createCatchSchema(Schema);
const TransformSchemaClass = createTransformSchema(Schema);
const PipeSchemaClass = createPipeSchema(Schema);
const ArraySchemaClass = createArraySchema(Schema);
const UnionSchemaClass = createUnionSchema(Schema);
const IntersectionSchemaClass = createIntersectionSchema(Schema);
const WhenSchemaClass = createWhenSchema(Schema);

export function union<Members extends readonly AnySchema[]>(members: Members): UnionSchema<Members> {
  return new UnionSchemaClass(members) as unknown as UnionSchema<Members>;
}

export function intersection<A extends AnySchema, B extends AnySchema>(a: A, b: B): IntersectionSchema<A, B> {
  return new IntersectionSchemaClass(a, b) as unknown as IntersectionSchema<A, B>;
}
