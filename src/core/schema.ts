import { ValiValidError } from './error';
import { createRootContext } from './context';
import type { ParseContext } from './context';
import type { ParseResult, SafeParseResult, ParseOptions, Severity, Issue } from './types';
import { valid, INVALID, isAsyncFunction, hasBlockingIssues } from './types';

/**
 * V8/SpiderMonkey/JavaScriptCore all phrase a real stack-overflow RangeError differently, but
 * every engine's message contains one of these substrings. Anything else (e.g. Intl's
 * "Invalid time zone specified") is a different RangeError and must not be treated as overflow.
 */
function isStackOverflowError(e: RangeError): boolean {
  const msg = e.message;
  return msg.includes('call stack') || msg.includes('too much recursion') || msg.includes('stack size exceeded');
}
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
import { createSwitchOnSchema } from '../modifiers/switch-on';
import type { SwitchOnSchema } from '../modifiers/switch-on';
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
  /** Sibling field names this check reads via `ctx.parent` (declared by `.superRefine(fn,
   * { watches })`) — feeds `Schema._dependsOn` so a consumer (e.g. `FormController.watchersOf()`)
   * can revalidate this field when one of its declared dependencies changes, the same way it
   * already does for `.when()`. */
  watches?: string[];
  /** Blocking-ness of a failing `.refine()`/`.check()` check (defaults to `'error'` when omitted
   * — every pre-existing check behaves exactly as before). See `Severity`/`hasBlockingIssues()`. */
  severity?: Severity;
  /** Tag(s) this check belongs to, for `ParseOptions.ruleSets`-based selective validation
   * (defaults to "always runs" when omitted — this check has no tag to match against, so it
   * can't be excluded). See `ParseOptions.ruleSets`. */
  ruleSet?: string | string[];
}

/** Shared by `safeParse()`/`safeParseAsync()`: once a result is confirmed non-blocking, any
 * non-error-severity issues collected along the way (warnings/info) ride along on the success
 * result instead of being silently dropped — omitted entirely (not an empty array) when there
 * are none, same "absent means none" convention as `Check.watches`. */
function buildSuccessResult<T>(value: T, issues: Issue[]): SafeParseResult<T> {
  const warnings = issues.filter((i) => i.severity && i.severity !== 'error');
  return warnings.length > 0 ? { success: true, data: value, warnings } : { success: true, data: value };
}

/** `.superRefine()`'s check body — extracted to a top-level function so the `this` member method
 * stays a single flat assignment (avoids nesting an inline closure's own branching inside the
 * check-object literal inside the method). Returns `false` (this check "failed", for
 * `run-checks.ts`'s bookkeeping) only if `fn` pushed at least one BLOCKING (error-severity, or
 * severity omitted) issue — a `fn` that only pushes `.addIssue({..., severity: 'warning'})` still
 * reports its issue(s) (already recorded by `fn` itself, nothing more to do here) but doesn't
 * fail this check, so `.safeParse()` isn't blocked by it either. */
function runSuperRefine<Output>(
  fn: (value: Output, ctx: ParseContext) => void | Promise<void>,
  value: Output,
  ctx: ParseContext,
): boolean | Promise<boolean> {
  const before = ctx.issues.length;
  const result = fn(value, ctx);
  const noNewBlockingIssues = () => !hasBlockingIssues(ctx.issues.slice(before));
  if (result instanceof Promise) {
    return result.then(noNewBlockingIssues);
  }
  return noNewBlockingIssues(); // false ⇒ _parse's generic loop won't double-report; superRefine reports via ctx directly
}

/**
 * Base class for every schema in vali-valid. A `Schema<Output, Input>` describes how to validate
 * (and optionally transform) a raw `Input` value into a typed `Output` value. All built-in schemas
 * (`StringSchema`, `ObjectSchema`, etc.) and all modifiers (`optional`, `nullable`, `transform`, ...)
 * extend this class, which provides the public parse entry points (`parse`/`safeParse`/`parseAsync`/
 * `safeParseAsync`) and the chainable modifier/combinator methods (`.optional()`, `.refine()`,
 * `.transform()`, `.pipe()`, `.or()`, `.and()`, `.when()`, etc.) shared by all of them.
 */
export abstract class Schema<Output = unknown, Input = Output> {
  declare readonly _output: Output;
  declare readonly _input: Input;

  /* public (not protected) — rollup-plugin-dts inlines Schema as an anonymous class expression
     when bundling multiple entries, and TS4094 forbids private/protected members on class
     expressions; see src/modifiers/optional.ts etc. for the same root cause. */
  _checks: Check[] = [];
  _metaInfo: { description?: string; data?: Record<string, unknown> } = {};
  _hasAsyncFlag = false;
  /** Flipped `true` by `WhenSchema`'s and `SwitchOnSchema`'s constructors (see modifiers/when.ts,
   * modifiers/switch-on.ts) — neither has an exported runtime identity to `instanceof`-check
   * against, so this getter is the supported way for a consumer (e.g. a framework adapter
   * deciding whether a field needs whole-object context to validate) to detect a `.when()`- or
   * `.switchOn()`-wrapped schema — both read a sibling via `ctx.parent` and so can't be validated
   * in isolation. The name predates `.switchOn()`; kept rather than renamed to avoid a breaking
   * change for any adapter already reading it. */
  _isWhenFlag = false;

  /** Subclass hook: validates/coerces `input` and returns the structural parse result. Called by
   * `_invokeParse()`; implementations do not need to run `this._checks` themselves for leaf schemas
   * that have none, but container schemas (object/array/union/etc.) MUST call `runOwnChecks()` on
   * their own result before returning so `.refine()`/`.superRefine()` actually run. */
  abstract _parse(input: unknown, ctx: ParseContext): ParseResult<Output>;

  /** Identity by default — overridden by codec nodes (future). Reserved hook, see spec §7.2. */
  _encode(value: Output): unknown {
    return value;
  }

  get _hasAsync(): boolean {
    return this._hasAsyncFlag;
  }

  get _isWhen(): boolean {
    return this._isWhenFlag;
  }

  /** Sibling field names this schema's validation depends on: `.when()`'s watched fields (see
   * `WhenSchema`'s override) plus any `watches` declared on a `.superRefine()` check chained
   * directly onto this schema. A form adapter uses this to know which fields to revalidate when
   * one of their siblings changes — previously only possible for `.when()`, via hand-rolled
   * duck-typing on its internal `fields` property. */
  get _dependsOn(): string[] {
    return this._checks.flatMap((c) => c.watches ?? []);
  }

  _check(code: string, fn: (value: Output, ctx: ParseContext) => boolean, msg?: MessageArg, params?: Record<string, unknown>, severity?: Severity, ruleSet?: string | string[]): this {
    this._checks.push({ code, validate: fn, msg, params, severity, ruleSet });
    return this;
  }

  _checkAsync(code: string, fn: (value: Output, ctx: ParseContext) => Promise<boolean>, msg?: MessageArg, params?: Record<string, unknown>, severity?: Severity, ruleSet?: string | string[]): this {
    this._checks.push({ code, validate: fn, msg, params, async: true, severity, ruleSet });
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
   * out of `safeParse()`/`safeParseAsync()`, which must never throw. Only a genuine stack-overflow
   * `RangeError` is converted (matched by message, below) — any OTHER `RangeError` (e.g.
   * `Intl.DateTimeFormat` throwing `"Invalid time zone specified"` for a bad `options.timezone`
   * string passed to `isWeekday()`/`isToday()`/etc. — found via adversarial stress testing: this
   * used to mislabel that as "input is too deeply nested", which is actively misleading to debug)
   * still propagates, same as any other programmer-error guard. See post-ship audit fix 3.
   */
  _invokeParse(input: unknown, ctx: ParseContext): ParseResult<Output> | Promise<ParseResult<Output>> {
    const onOverflow = (e: unknown): ParseResult<Output> => {
      if (!(e instanceof RangeError)) throw e;
      if (isStackOverflowError(e)) {
        ctx.addIssue({ code: 'max_depth_exceeded', message: 'Maximum call stack size exceeded — input is too deeply nested' });
        return INVALID;
      }
      // Some other RangeError (e.g. Intl.DateTimeFormat rejecting an invalid options.timezone
      // string) — still must not escape safeParse()/safeParseAsync(), but report its own
      // message/code instead of mislabeling it as a stack overflow.
      ctx.addIssue({ code: 'invalid_check_configuration', message: e.message });
      return INVALID;
    };
    try {
      const result = this._parse(input, ctx);
      return result instanceof Promise ? result.catch(onOverflow) : result;
    } catch (e) {
      return onOverflow(e);
    }
  }

  /**
   * Synchronously parses `input` and returns the typed, validated value.
   *
   * - Throws `ValiValidError` (containing all collected `issues`) when `input` fails validation.
   * - Throws a plain `Error` (programmer misuse, not a validation failure) if this schema has any
   *   async rule (`.refine`/`check` registered as async) — use `parseAsync()` instead.
   * - Never returns a `Promise`; if you need async rules, use `parseAsync()`.
   */
  parse(input: unknown): Output {
    if (this._hasAsync) {
      throw new Error('[vali-valid] This schema has async rules; use parseAsync() instead.');
    }
    const ctx = createRootContext(input);
    const result = this._invokeParse(input, ctx);
    if (result instanceof Promise) {
      throw new Error('[vali-valid] Async result from a sync parse — use parseAsync().');
    }
    if (result.status === 'invalid' || hasBlockingIssues(ctx.issues)) {
      throw new ValiValidError(ctx.issues, input);
    }
    return (result as { status: 'valid'; value: Output }).value;
  }

  /**
   * Synchronously parses `input` and returns a discriminated result instead of throwing on
   * validation failure: `{ success: true, data }` or `{ success: false, error }` where `error`
   * is a `ValiValidError`. Never throws for a validation failure — the only case it throws is the
   * same programmer-misuse case as `parse()`: calling this on a schema that has async rules
   * (use `safeParseAsync()` instead).
   */
  safeParse(input: unknown, options?: ParseOptions): SafeParseResult<Output> {
    if (this._hasAsync) {
      throw new Error('[vali-valid] This schema has async rules; use safeParseAsync() instead.');
    }
    const ctx = createRootContext(input, options);
    const result = this._invokeParse(input, ctx);
    if (result instanceof Promise) {
      throw new Error('[vali-valid] Async result from a sync parse — use safeParseAsync().');
    }
    if (result.status === 'invalid' || hasBlockingIssues(ctx.issues)) {
      return { success: false, error: new ValiValidError(ctx.issues, input) };
    }
    return buildSuccessResult((result as { status: 'valid'; value: Output }).value, ctx.issues);
  }

  /**
   * Async counterpart to `parse()` — awaits any async rules (e.g. a `.refine()` backed by a DB/
   * network lookup) before resolving. Works for schemas with only sync rules too, so it is always
   * safe to call, unlike `parse()`. Throws `ValiValidError` on validation failure, same as `parse()`.
   */
  async parseAsync(input: unknown): Promise<Output> {
    const ctx = createRootContext(input, undefined, true);
    const result = await this._invokeParse(input, ctx);
    if (result.status === 'invalid' || hasBlockingIssues(ctx.issues)) {
      throw new ValiValidError(ctx.issues, input);
    }
    return (result as { status: 'valid'; value: Output }).value;
  }

  /**
   * Async counterpart to `safeParse()` — awaits any async rules, then resolves to
   * `{ success: true, data }` or `{ success: false, error }`. Never throws on validation failure;
   * always safe to call regardless of whether the schema has async rules.
   */
  async safeParseAsync(input: unknown, options?: ParseOptions): Promise<SafeParseResult<Output>> {
    const ctx = createRootContext(input, options, true);
    const result = await this._invokeParse(input, ctx);
    if (result.status === 'invalid' || hasBlockingIssues(ctx.issues)) {
      return { success: false, error: new ValiValidError(ctx.issues, input) };
    }
    return buildSuccessResult((result as { status: 'valid'; value: Output }).value, ctx.issues);
  }

  /** Attaches a human-readable description, stored in `_metaInfo` for introspection/doc-gen tools. */
  describe(text: string): this {
    this._metaInfo.description = text;
    return this;
  }

  /** Merges arbitrary metadata into `_metaInfo.data` (shallow merge — later calls win per key). */
  meta(data: Record<string, unknown>): this {
    this._metaInfo.data = { ...this._metaInfo.data, ...data };
    return this;
  }

  /** Wraps this schema so `undefined` input is accepted as-is, bypassing this schema's own checks. */
  optional(): OptionalSchemaType<this> {
    return new OptionalSchemaClass(this) as unknown as OptionalSchemaType<this>;
  }

  /** Wraps this schema so `null` input is accepted as-is, bypassing this schema's own checks. */
  nullable(): NullableSchemaType<this> {
    return new NullableSchemaClass(this) as unknown as NullableSchemaType<this>;
  }

  /** Wraps this schema so both `null` and `undefined` input are accepted as-is (`optional() + nullable()` combined). */
  nullish(): NullishSchemaType<this> {
    return new NullishSchemaClass(this) as unknown as NullishSchemaType<this>;
  }

  /**
   * Wraps this schema so a missing/`undefined` input is substituted with `value` (or the result of
   * calling it, if a function — invoked fresh per parse, so mutable defaults like arrays/objects
   * aren't shared across calls) before this schema's own `_parse()`/checks run. Unlike `.catch()`,
   * the substituted default IS validated by this schema's own checks (and any `.refine()`/
   * `.superRefine()` chained on it), since it's injected *before* parsing, not substituted after
   * a failure.
   */
  default(value: Output | (() => Output)): DefaultSchemaType<this> {
    return new DefaultSchemaClass(this, value) as unknown as DefaultSchemaType<this>;
  }

  /**
   * Wraps this schema so that if parsing `input` fails for any reason, `fallback` (or the result of
   * calling it, if a function) is returned instead of an error. Unlike `.default()`, the fallback
   * value is never passed through this inner schema's own `_parse()`/checks — it's substituted
   * after a failed attempt, not validated. However, any `.refine()`/`.superRefine()`/`.check()`
   * chained AFTER `.catch()` (on the wrapper itself) DOES run against the final value, fallback
   * included — only this schema's own, pre-existing checks are skipped for the fallback.
   */
  catch(fallback: Output | (() => Output)): CatchSchemaType<this> {
    return new CatchSchemaClass(this, fallback) as unknown as CatchSchemaType<this>;
  }

  /** Adds a custom validation check: `fn` receives the already-parsed value and returns `true`
   * (valid) or `false` (invalid, reported with `msg` or the default `refine` message). For richer
   * control over the reported issue(s), use `superRefine()` instead. `fn` may be `async` — detected
   * via `isAsyncFunction()` (`core/types.ts`), same convention as `superRefine()` — which routes
   * the check through `_checkAsync()` so `.parse()`/`.safeParse()` correctly reject upfront with
   * "use parseAsync()" instead of either silently passing or throwing a raw error from inside
   * `runChecks()` (round-2 stress test finding: `.refine(async fn)` had no detection at all prior
   * to this fix, the same defect class as `superRefine()`'s pre-fix bug).
   *
   * `options.severity` (defaults to `'error'`) controls whether a failure here blocks the parse —
   * `'warning'`/`'info'` still report the issue but never flip `safeParse()`'s result to
   * `success: false`; see `Severity`. `options.ruleSet` tags this check for
   * `ParseOptions.ruleSets`-based selective validation; omitted means it always runs. */
  refine(fn: (value: Output) => boolean | Promise<boolean>, msg?: MessageArg, options?: { severity?: Severity; ruleSet?: string | string[] }): this {
    const isAsyncFn = isAsyncFunction(fn);
    if (isAsyncFn) {
      return this._checkAsync('refine', (v) => fn(v) as Promise<boolean>, msg, undefined, options?.severity, options?.ruleSet);
    }
    return this._check('refine', (v) => fn(v) as boolean, msg, undefined, options?.severity, options?.ruleSet);
  }

  /**
   * Like `refine()`, but `fn` reports issues itself via `ctx.addIssue(...)` (so it can add
   * multiple issues, set a custom `path`, or vary the message/code per failure) instead of
   * returning a boolean. `fn` may be `async` (e.g. awaiting a DB/network lookup before calling
   * `ctx.addIssue()`) — detected via `isAsyncFunction()` (`core/types.ts`) at registration
   * time, same convention as every other async-detection in this codebase (see `.when()`'s
   * `_hasAsync` propagation). When detected, this marks the check async (routes through
   * `runChecksAsync()`, which actually `await`s it) and sets `_hasAsyncFlag` so `.parse()`/
   * `.safeParse()` correctly reject the schema upfront with "use parseAsync()" instead of
   * silently resolving before the async body has run.
   *
   * Root-cause bug fixed here (round-2 stress test): previously `fn`'s return value was
   * discarded unconditionally and `ctx.issues.length === before` was read immediately — for an
   * `async` `fn`, that read happened before the function's body (past its first `await`) ever
   * ran, so `fn` was fired-and-forgotten and its `ctx.addIssue()` calls landed on an
   * already-resolved/already-thrown `ParseResult`/`ValiValidError`, making the whole check a
   * silent no-op. A plain sync function that manually returns a `Promise` instance (not via the
   * `async` keyword) IS still detected, since the fallback check is `instanceof Promise`, not the
   * `AsyncFunction` heuristic alone — but a function returning a duck-typed, non-`Promise`
   * thenable is NOT caught by either check and silently reproduces this same no-op bug. Always
   * write `async (data, ctx) => {...}` (or return a real `Promise`) to get the real fix.
   *
   * `ctx.addIssue({ ..., severity: 'warning' | 'info' })` reports a non-blocking issue — unlike
   * the default (omitted, meaning `'error'`), it never flips `safeParse()`'s result to
   * `success: false`; see `Severity`. A single `fn` can freely mix blocking and non-blocking
   * `addIssue()` calls. `options.ruleSet` tags this whole check for `ParseOptions.ruleSets`-based
   * selective validation, same convention as `.refine()`'s `options.ruleSet`.
   */
  superRefine(
    fn: (value: Output, ctx: ParseContext) => void | Promise<void>,
    options?: { watches?: string[]; ruleSet?: string | string[] },
  ): this {
    const isAsyncFn = isAsyncFunction(fn);
    const check: Check = {
      code: 'superRefine',
      validate: (v: Output, ctx: ParseContext) => runSuperRefine(fn, v, ctx),
      watches: options?.watches,
      ruleSet: options?.ruleSet,
    };
    if (isAsyncFn) {
      check.async = true;
      this._hasAsyncFlag = true;
    }
    this._checks.push(check);
    return this;
  }

  /** Wraps this schema so a successful parse is piped through `fn`, producing a new output type `U`.
   * `fn` may return `ABORT` (see `types.ts`) to signal failure without a value. Runs after this
   * schema's own checks have passed. */
  transform<U>(fn: TransformFn<Output, U>): TransformSchemaType<this, U> {
    return new TransformSchemaClass(this, fn) as unknown as TransformSchemaType<this, U>;
  }

  /** Chains this schema's output into `target` as its input: parses with this schema first, then
   * feeds the resulting value into `target.parse()`. Useful for e.g. `string().pipe(number())` style
   * coercion pipelines. */
  pipe<U>(target: Schema<U, any>): PipeSchemaType<this, Schema<U, any>> {
    return new PipeSchemaClass(this, target) as unknown as PipeSchemaType<this, Schema<U, any>>;
  }

  /** Type-only brand: tags `Output` with a nominal `B` marker so structurally-identical types
   * (e.g. two different `string` schemas) aren't interchangeable in TypeScript. Has no runtime
   * effect — it does not add any check. */
  brand<B extends string>(): Schema<import('../modifiers/brand').Brand<Output, B>, Input> {
    return this as unknown as Schema<import('../modifiers/brand').Brand<Output, B>, Input>;
  }

  /** Type-only: marks `Output` as `Readonly` for TypeScript consumers. Has no runtime effect — it
   * does not freeze the value or add any check. */
  readonly(): Schema<Readonly<Output>, Input> {
    return this as unknown as Schema<Readonly<Output>, Input>;
  }

  /** Wraps this schema as the element schema of an array, producing an `ArraySchema<this>`. */
  array(): ArraySchema<this> {
    return new ArraySchemaClass(this) as unknown as ArraySchema<this>;
  }

  /** Combines this schema with `other` into a 2-member union: input is valid if it matches either. */
  or<S extends AnySchema>(other: S): UnionSchema<[this, S]> {
    return new UnionSchemaClass([this, other]) as unknown as UnionSchema<[this, S]>;
  }

  /** Combines this schema with `other` into an intersection: input must satisfy both, and for object
   * schemas the resulting output is the merge of both parsed shapes. */
  and<S extends AnySchema>(other: S): IntersectionSchema<this, S> {
    return new IntersectionSchemaClass(this, other) as unknown as IntersectionSchema<this, S>;
  }

  /**
   * Conditionally swaps this schema for another based on sibling field(s) in the same object,
   * evaluated at parse time against the object being validated. `config.is` tests the value(s) of
   * `fieldOrFields`; if it returns (or equals) truthy, `config.then` is used in place of this schema,
   * otherwise `config.otherwise` (if given) is used, otherwise this schema's own checks apply as-is.
   * This is a **runtime-only** behavior switch — the statically inferred TS output type is always
   * this schema's type, regardless of which branch runs at parse time.
   */
  when(fieldOrFields: string | string[], config: WhenConfig<this>): WhenSchema<this> {
    const fields = Array.isArray(fieldOrFields) ? fieldOrFields : [fieldOrFields];
    return new WhenSchemaClass(this, fields, config) as unknown as WhenSchema<this>;
  }

  /**
   * Fluent switch/case over a sibling discriminator field: `.switchOn('plan').case('free', then1)
   * .case('pro', then2).default(fallback)`. Each `.case(value, then)` is tried in order (first
   * `===` match wins, no fallthrough); `.default()` runs when none match (falls back to this
   * schema itself if `.default()` is never called). Unlike `.when()` — a single binary branch
   * declared up front in one call — this reads naturally as an N-way switch without manually
   * nesting `.when()` inside `otherwise` for a 3rd+ branch. Same **runtime-only** behavior-switch
   * caveat as `.when()`: the statically inferred TS output type is always this schema's type.
   */
  switchOn(field: string): SwitchOnSchema<this> {
    return new SwitchOnSchemaClass(this, field) as unknown as SwitchOnSchema<this>;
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
const SwitchOnSchemaClass = createSwitchOnSchema(Schema);

/** Creates a schema valid if the input matches ANY of `members`. Equivalent to chaining `.or()`
 * repeatedly, but accepts an arbitrary-length array up front. */
export function union<Members extends readonly AnySchema[]>(members: Members): UnionSchema<Members> {
  return new UnionSchemaClass(members) as unknown as UnionSchema<Members>;
}

/** Creates a schema valid only if the input satisfies BOTH `a` and `b`. Equivalent to `a.and(b)`. */
export function intersection<A extends AnySchema, B extends AnySchema>(a: A, b: B): IntersectionSchema<A, B> {
  return new IntersectionSchemaClass(a, b) as unknown as IntersectionSchema<A, B>;
}
