# vali-valid v4.0.0 Core Rewrite — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the v3.1.0 flat forms engine with a schema-first, Zod-shaped, tree-based validation core (parse/safeParse/parseAsync, vv.infer, 74+ built-in validators reused as predicates) per the approved design spec.

**Architecture:** A recursive `Schema<Output, Input>` tree. Leaf nodes (string/number/boolean/date/bigint/literal/enum) run a fixed pipeline (preprocess → coerce → type-check → mutators → checks → transform). Composite nodes (object/array/union/discriminatedUnion/intersection/lazy) descend into children, pushing path segments onto a shared `ParseContext`, and NEVER throw inside `_parse` — they accumulate `Issue[]` so all errors surface in one pass (F8). Type-changing operations (`optional`/`nullable`/`default`/`catch`/`array`/`or`/`transform`/`pipe`) return a NEW wrapper schema; same-type builder methods (built-in checks like `.email()`) mutate `this._checks` and return `this`.

**Tech Stack:** TypeScript 5.5 (strict), tsup (dual ESM/CJS, multi-entry), Vitest (+ `expectTypeOf` for type-level tests), zero runtime deps.

**Spec:** `docs/superpowers/specs/2026-10-16-vali-valid-v4-rewrite-design.md` (9 rounds, all closed). Deferred features (JSONSchema, codec, queryParams, file/image): `docs/superpowers/specs/2026-10-16-vali-valid-future-features.md` — NOT part of this plan.

## Global Constraints

- Zero runtime dependencies (`package.json` `dependencies` stays empty; only `devDependencies`).
- `"sideEffects": false` must hold — no module may run global-mutating code at import time (registry population happens lazily, inside factory/registration calls, never at module top level).
- TypeScript strict mode stays on (`tsconfig.json` already has it).
- Mutation convention (fills a gap the spec left open, pin it once, apply everywhere): built-in check methods (`.email()`, `.minLength()`, `.int()`, …) push to `this._checks` and `return this` (same type, in place — matches the v3 `RuleBuilder` convention). Type-changing modifiers (`optional`, `nullable`, `nullish`, `default`, `catch`, `array`, `or`, `transform`, `pipe`) return a **new wrapper instance** that holds a reference to the original schema — never mutate-and-recast, because the generic parameter actually changes.
- `_parse` never throws. Only `parse()`/`parseAsync()` throw (via `ValiValidError`), after collecting all issues.
- i18n message functions take **named params** (`({ min }) => ...`), not positional (`(min) => ...`) — a breaking change from v3's format, ported content-for-content.
- Coverage threshold for `src/`: **≥90%** (`vitest.config.ts`).
- Build artifacts and legacy files are only deleted in the final packaging phase (Phase 10), after their replacement is tested — never delete-then-build.
- Every new file lives under the `src/` layout from spec §9.3: `core/`, `schemas/`, `modifiers/`, `coerce/`, `registry/`, `validators/`, `i18n/`, `form/`, `compat/`.

---

## Phase 1 — Core engine foundation

### Task 1: Core types — `Issue`, `ParseContext`, `ParseResult`, `ValiValidError`

**Files:**
- Create: `src/core/types.ts`
- Create: `src/core/context.ts`
- Create: `src/core/error.ts`
- Test: `src/__tests__/core/error.test.ts`

**Interfaces:**
- Produces: `Issue`, `ParseResult<T>`, `valid(value)`, `INVALID`, `ABORT` symbol, `ParseContext`, `createRootContext(options?)`, `ValiValidError`.

- [ ] **Step 1: Write `src/core/types.ts`**

```ts
export interface Issue {
  path: (string | number)[];
  code: string;
  message: string;
  params?: Record<string, unknown>;
  unionErrors?: Issue[][];
}

export type ParseResult<T> =
  | { status: 'valid'; value: T }
  | { status: 'invalid' };

export function valid<T>(value: T): ParseResult<T> {
  return { status: 'valid', value };
}

export const INVALID: ParseResult<never> = { status: 'invalid' };

/** Sentinel returned by a `transform` callback to signal abort-without-value. */
export const ABORT = Symbol('vali-valid.ABORT');

export type SafeParseResult<T> =
  | { success: true; data: T }
  | { success: false; error: import('./error').ValiValidError };

export interface ParseOptions {
  criteriaMode?: 'all' | 'firstError';
  locale?: string;
}
```

- [ ] **Step 2: Write `src/core/context.ts`**

```ts
import type { Issue, ParseOptions } from './types';
import { getMessageForLocale, getLocale } from '../i18n/index';
import type { Locale } from '../i18n/index';

export interface ParseContext {
  path: (string | number)[];
  parent: unknown;
  root: unknown;
  issues: Issue[];
  criteriaMode: 'all' | 'firstError';
  locale: string | undefined;
  async: boolean;
  addIssue(partial: { code: string; message?: string; params?: Record<string, unknown>; path?: (string | number)[]; unionErrors?: Issue[][] }): void;
}

export function createRootContext(root: unknown, options?: ParseOptions, isAsync = false): ParseContext {
  const issues: Issue[] = [];
  const ctx: ParseContext = {
    path: [],
    parent: undefined,
    root,
    issues,
    criteriaMode: options?.criteriaMode ?? 'all',
    locale: options?.locale,
    async: isAsync,
    addIssue(partial) {
      const locale = (ctx.locale ?? getLocale()) as Locale;
      const message = partial.message ?? getMessageForLocale(partial.code, locale, partial.params ?? {});
      issues.push({
        path: partial.path ?? [...ctx.path],
        code: partial.code,
        message,
        params: partial.params,
        unionErrors: partial.unionErrors,
      });
    },
  };
  return ctx;
}

/** Runs `fn` with `segment` pushed onto `ctx.path`, always popping afterward (even on throw). */
export function withPathSegment<T>(ctx: ParseContext, segment: string | number, fn: () => T): T {
  ctx.path.push(segment);
  try {
    return fn();
  } finally {
    ctx.path.pop();
  }
}
```

> `i18n/index.ts` (`getMessageForLocale`, `getLocale`, `Locale`) does not exist yet in the v4 shape — it is ported in Phase 8 (Task 26). For this task, stub it minimally so `context.ts` compiles: create a temporary `src/i18n/index.ts` re-exporting the **existing v3** `getMessageForLocale`/`getLocale`/`Locale` unchanged (they already take `(key, locale, ...args)` — compatible enough for now; Task 26 will change the message *format*, not these function signatures). Do not delete the v3 `src/i18n/*.ts` files yet.

- [ ] **Step 3: Write `src/core/error.ts`**

```ts
import type { Issue } from './types';

export class ValiValidError extends Error {
  issues: Issue[];
  input?: unknown;

  constructor(issues: Issue[], input?: unknown) {
    super(issues[0]?.message ?? 'Validation failed');
    this.name = 'ValiValidError';
    this.issues = issues;
    this.input = input;
  }

  /** Flat map keyed by serialized path — for forms: `{ 'address.zip': ['...'] }`. */
  flatten(): Record<string, string[]> {
    const out: Record<string, string[]> = {};
    for (const issue of this.issues) {
      const key = issue.path
        .map((seg, i) => (typeof seg === 'number' ? `[${seg}]` : i === 0 ? String(seg) : `.${seg}`))
        .join('');
      (out[key] ??= []).push(issue.message);
    }
    return out;
  }

  /** Nested tree mirroring the schema shape. Each node's own issues live under `_errors`. */
  format(): Record<string, any> {
    const root: Record<string, any> = {};
    for (const issue of this.issues) {
      if (issue.path.length === 0) {
        (root._errors ??= []).push(issue.message);
        continue;
      }
      let node = root;
      for (let i = 0; i < issue.path.length; i++) {
        const seg = issue.path[i];
        const isLast = i === issue.path.length - 1;
        node[seg] ??= {};
        if (isLast) (node[seg]._errors ??= []).push(issue.message);
        node = node[seg];
      }
    }
    return root;
  }
}
```

- [ ] **Step 4: Write the failing test**

```ts
// src/__tests__/core/error.test.ts
import { describe, it, expect } from 'vitest';
import { ValiValidError } from '../../core/error';

describe('ValiValidError', () => {
  it('flatten() serializes nested + indexed paths', () => {
    const err = new ValiValidError([
      { path: ['address', 'zip'], code: 'exactLength', message: 'Must be exactly 5 digits' },
      { path: ['contacts', 0, 'city'], code: 'required', message: 'Required' },
    ]);
    expect(err.flatten()).toEqual({
      'address.zip': ['Must be exactly 5 digits'],
      'contacts[0].city': ['Required'],
    });
  });

  it('format() builds a nested tree with leaf _errors', () => {
    const err = new ValiValidError([
      { path: ['address', 'zip'], code: 'exactLength', message: 'Must be exactly 5 digits' },
    ]);
    expect(err.format()).toEqual({ address: { zip: { _errors: ['Must be exactly 5 digits'] } } });
  });

  it('format() puts top-level issues under root _errors', () => {
    const err = new ValiValidError([{ path: [], code: 'custom', message: 'Bad root value' }]);
    expect(err.format()).toEqual({ _errors: ['Bad root value'] });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/__tests__/core/error.test.ts`
Expected: FAIL — module `../../core/error` not found.

- [ ] **Step 3: Implement (already written above in Steps 1–3) and run again**

Run: `npx vitest run src/__tests__/core/error.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 4: Commit**

```bash
git add src/core/types.ts src/core/context.ts src/core/error.ts src/i18n/index.ts src/__tests__/core/error.test.ts
git commit -m "feat(core): Issue/ParseContext/ValiValidError foundation"
```

---

### Task 2: `Schema` abstract base — sync parse/safeParse

**Files:**
- Create: `src/core/schema.ts`
- Test: `src/__tests__/core/schema.test.ts`

**Interfaces:**
- Consumes: `ParseResult`, `valid`, `INVALID` (Task 1 `types.ts`), `createRootContext` (Task 1 `context.ts`), `ValiValidError` (Task 1 `error.ts`).
- Produces: `abstract class Schema<Output, Input>` with `parse`, `safeParse`, `_parse` (abstract), `_hasAsync` getter, `_checks: Check[]`, `_check(code, fn, msg?, params?)`, `describe`, `meta`.

- [ ] **Step 1: Write the failing test using a minimal concrete subclass**

```ts
// src/__tests__/core/schema.test.ts
import { describe, it, expect } from 'vitest';
import { Schema } from '../../core/schema';
import { valid, INVALID } from '../../core/types';
import type { ParseContext } from '../../core/context';

/** Smallest possible concrete Schema for testing the base class in isolation. */
class TestNumberSchema extends Schema<number> {
  _parse(input: unknown, ctx: ParseContext) {
    if (typeof input !== 'number') {
      ctx.addIssue({ code: 'invalid_type', message: 'Expected number' });
      return INVALID;
    }
    for (const check of this._checks) {
      if (!check.validate(input, ctx)) {
        ctx.addIssue({ code: check.code, message: check.msg, params: check.params });
        if (ctx.criteriaMode === 'firstError') return INVALID;
      }
    }
    return this._checks.every((c) => c.validate(input, ctx)) ? valid(input) : INVALID;
  }
  positive(msg?: string) {
    return this._check('numberPositive', (v: number) => v > 0, msg);
  }
}

describe('Schema base — parse/safeParse', () => {
  it('parse() returns the value when valid', () => {
    const s = new TestNumberSchema();
    expect(s.parse(5)).toBe(5);
  });

  it('parse() throws ValiValidError when invalid', () => {
    const s = new TestNumberSchema();
    expect(() => s.parse('nope')).toThrow('Expected number');
  });

  it('safeParse() never throws, returns discriminated result', () => {
    const s = new TestNumberSchema().positive('must be positive');
    const bad = s.safeParse(-1);
    expect(bad.success).toBe(false);
    if (!bad.success) expect(bad.error.issues[0].code).toBe('numberPositive');

    const ok = s.safeParse(5);
    expect(ok).toEqual({ success: true, data: 5 });
  });

  it('describe()/meta() are chainable and store metadata', () => {
    const s = new TestNumberSchema().describe('an amount').meta({ example: 10 });
    expect(s._metaInfo).toEqual({ description: 'an amount', data: { example: 10 } });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/__tests__/core/schema.test.ts`
Expected: FAIL — `../../core/schema` not found.

- [ ] **Step 3: Write `src/core/schema.ts`**

```ts
import { ValiValidError } from './error';
import { createRootContext } from './context';
import type { ParseContext } from './context';
import type { ParseResult, SafeParseResult, ParseOptions } from './types';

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

  protected _checks: Check[] = [];
  protected _metaInfo: { description?: string; data?: Record<string, unknown> } = {};
  protected _hasAsyncFlag = false;

  abstract _parse(input: unknown, ctx: ParseContext): ParseResult<Output>;

  /** Identity by default — overridden by codec nodes (future). Reserved hook, see spec §7.2. */
  _encode(value: Output): unknown {
    return value;
  }

  get _hasAsync(): boolean {
    return this._hasAsyncFlag;
  }

  protected _check(code: string, fn: (value: Output, ctx: ParseContext) => boolean, msg?: MessageArg, params?: Record<string, unknown>): this {
    this._checks.push({ code, validate: fn, msg, params });
    return this;
  }

  parse(input: unknown): Output {
    if (this._hasAsync) {
      throw new Error('[vali-valid] This schema has async rules; use parseAsync() instead.');
    }
    const ctx = createRootContext(input);
    const result = this._parse(input, ctx);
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
    const result = this._parse(input, ctx);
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
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/__tests__/core/schema.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add src/core/schema.ts src/__tests__/core/schema.test.ts
git commit -m "feat(core): Schema abstract base with sync parse/safeParse"
```

---

### Task 3: Async parse — `parseAsync`/`safeParseAsync` + async checks

**Files:**
- Modify: `src/core/schema.ts`
- Test: `src/__tests__/core/schema-async.test.ts`

**Interfaces:**
- Consumes: `Check.async` flag (Task 2), `ParseContext.async` (Task 1).
- Produces: `Schema.parseAsync(input)`, `Schema.safeParseAsync(input, options?)`, `protected _checkAsync(code, asyncFn, msg?, params?)`.

- [ ] **Step 1: Write the failing test**

```ts
// src/__tests__/core/schema-async.test.ts
import { describe, it, expect } from 'vitest';
import { Schema } from '../../core/schema';
import { valid, INVALID } from '../../core/types';
import type { ParseContext } from '../../core/context';

class TestAsyncSchema extends Schema<string> {
  constructor() {
    super();
    this._hasAsyncFlag = true;
  }
  unique(check: (v: string) => Promise<boolean>, msg?: string) {
    return this._checkAsync('unique', check, msg);
  }
  async _parse(input: unknown, ctx: ParseContext) {
    if (typeof input !== 'string') {
      ctx.addIssue({ code: 'invalid_type', message: 'Expected string' });
      return INVALID;
    }
    for (const check of this._checks) {
      const ok = check.async ? await check.validate(input, ctx) : check.validate(input, ctx);
      if (!ok) {
        ctx.addIssue({ code: check.code, message: check.msg, params: check.params });
        if (ctx.criteriaMode === 'firstError') return INVALID;
      }
    }
    return ctx.issues.length > 0 ? INVALID : valid(input);
  }
}

describe('Schema base — parseAsync/safeParseAsync', () => {
  it('parse() throws a clear error when the schema has async rules', () => {
    const s = new TestAsyncSchema();
    expect(() => s.parse('x')).toThrow(/parseAsync/);
  });

  it('parseAsync() awaits async checks and returns the value', async () => {
    const s = new TestAsyncSchema().unique(async (v) => v === 'free');
    await expect(s.parseAsync('free')).resolves.toBe('free');
  });

  it('safeParseAsync() never throws', async () => {
    const s = new TestAsyncSchema().unique(async (v) => v === 'free', 'taken');
    const result = await s.safeParseAsync('taken');
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0].message).toBe('taken');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/__tests__/core/schema-async.test.ts`
Expected: FAIL — `_checkAsync` is not a function; `parseAsync` is not a function.

- [ ] **Step 3: Add to `src/core/schema.ts`** (inside the `Schema` class, alongside `_check`)

```ts
  protected _checkAsync(code: string, fn: (value: Output, ctx: ParseContext) => Promise<boolean>, msg?: MessageArg, params?: Record<string, unknown>): this {
    this._checks.push({ code, validate: fn, msg, params, async: true });
    this._hasAsyncFlag = true;
    return this;
  }

  async parseAsync(input: unknown): Promise<Output> {
    const ctx = createRootContext(input, undefined, true);
    const result = await (this._parse(input, ctx) as ParseResult<Output> | Promise<ParseResult<Output>>);
    if (result.status === 'invalid' || ctx.issues.length > 0) {
      throw new ValiValidError(ctx.issues, input);
    }
    return (result as { status: 'valid'; value: Output }).value;
  }

  async safeParseAsync(input: unknown, options?: ParseOptions): Promise<SafeParseResult<Output>> {
    const ctx = createRootContext(input, options, true);
    const result = await (this._parse(input, ctx) as ParseResult<Output> | Promise<ParseResult<Output>>);
    if (result.status === 'invalid' || ctx.issues.length > 0) {
      return { success: false, error: new ValiValidError(ctx.issues, input) };
    }
    return { success: true, data: (result as { status: 'valid'; value: Output }).value };
  }
```

> `_parse`'s declared return type stays `ParseResult<Output>` for sync schemas; async schemas override `_parse` as `async _parse(...): Promise<ParseResult<Output>>`, which is assignable because `parseAsync`/`safeParseAsync` await it unconditionally.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/__tests__/core/schema-async.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add src/core/schema.ts src/__tests__/core/schema-async.test.ts
git commit -m "feat(core): parseAsync/safeParseAsync + async checks"
```

---

### Task 4: Type-changing wrappers — `optional`/`nullable`/`nullish`

**Files:**
- Create: `src/modifiers/optional.ts`
- Create: `src/modifiers/nullable.ts`
- Create: `src/modifiers/nullish.ts`
- Modify: `src/core/schema.ts` (add `optional()`, `nullable()`, `nullish()` methods)
- Test: `src/__tests__/modifiers/optional-nullable.test.ts`

**Interfaces:**
- Consumes: `Schema`, `ParseResult`, `valid` (Tasks 1–2).
- Produces: `OptionalSchema<S>`, `NullableSchema<S>`, `NullishSchema<S>`; `Schema.optional()`, `.nullable()`, `.nullish()`.

- [ ] **Step 1: Write the failing test**

```ts
// src/__tests__/modifiers/optional-nullable.test.ts
import { describe, it, expect } from 'vitest';
import { Schema } from '../../core/schema';
import { valid, INVALID } from '../../core/types';
import type { ParseContext } from '../../core/context';

class TestString extends Schema<string> {
  _parse(input: unknown, ctx: ParseContext) {
    if (typeof input !== 'string') {
      ctx.addIssue({ code: 'invalid_type', message: 'Expected string' });
      return INVALID;
    }
    return valid(input);
  }
}

describe('optional/nullable/nullish wrappers', () => {
  it('optional() lets undefined through, still validates defined values', () => {
    const s = new TestString().optional();
    expect(s.safeParse(undefined)).toEqual({ success: true, data: undefined });
    expect(s.safeParse('x')).toEqual({ success: true, data: 'x' });
    expect(s.safeParse(5).success).toBe(false);
  });

  it('nullable() lets null through, rejects undefined', () => {
    const s = new TestString().nullable();
    expect(s.safeParse(null)).toEqual({ success: true, data: null });
    expect(s.safeParse(undefined).success).toBe(false);
  });

  it('nullish() lets null AND undefined through', () => {
    const s = new TestString().nullish();
    expect(s.safeParse(null)).toEqual({ success: true, data: null });
    expect(s.safeParse(undefined)).toEqual({ success: true, data: undefined });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/__tests__/modifiers/optional-nullable.test.ts`
Expected: FAIL — `.optional is not a function`.

- [ ] **Step 3: Write `src/modifiers/optional.ts`**

```ts
import { Schema } from '../core/schema';
import { valid } from '../core/types';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';

export class OptionalSchema<S extends Schema<any, any>> extends Schema<S['_output'] | undefined, S['_input'] | undefined> {
  constructor(private inner: S) {
    super();
    this._hasAsyncFlag = inner._hasAsync;
  }
  _parse(input: unknown, ctx: ParseContext): ParseResult<S['_output'] | undefined> {
    if (input === undefined) return valid(undefined);
    return this.inner._parse(input, ctx) as ParseResult<S['_output'] | undefined>;
  }
}
```

- [ ] **Step 4: Write `src/modifiers/nullable.ts`**

```ts
import { Schema } from '../core/schema';
import { valid } from '../core/types';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';

export class NullableSchema<S extends Schema<any, any>> extends Schema<S['_output'] | null, S['_input'] | null> {
  constructor(private inner: S) {
    super();
    this._hasAsyncFlag = inner._hasAsync;
  }
  _parse(input: unknown, ctx: ParseContext): ParseResult<S['_output'] | null> {
    if (input === null) return valid(null);
    return this.inner._parse(input, ctx) as ParseResult<S['_output'] | null>;
  }
}
```

- [ ] **Step 5: Write `src/modifiers/nullish.ts`**

```ts
import { Schema } from '../core/schema';
import { valid } from '../core/types';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';

export class NullishSchema<S extends Schema<any, any>> extends Schema<S['_output'] | null | undefined, S['_input'] | null | undefined> {
  constructor(private inner: S) {
    super();
    this._hasAsyncFlag = inner._hasAsync;
  }
  _parse(input: unknown, ctx: ParseContext): ParseResult<S['_output'] | null | undefined> {
    if (input === null || input === undefined) return valid(input as null | undefined);
    return this.inner._parse(input, ctx) as ParseResult<S['_output'] | null | undefined>;
  }
}
```

- [ ] **Step 6: Add to `src/core/schema.ts`** (import the three classes at top, add methods to `Schema`)

```ts
  optional(): import('../modifiers/optional').OptionalSchema<this> {
    const { OptionalSchema } = require('../modifiers/optional') as typeof import('../modifiers/optional');
    return new OptionalSchema(this);
  }
  nullable(): import('../modifiers/nullable').NullableSchema<this> {
    const { NullableSchema } = require('../modifiers/nullable') as typeof import('../modifiers/nullable');
    return new NullableSchema(this);
  }
  nullish(): import('../modifiers/nullish').NullishSchema<this> {
    const { NullishSchema } = require('../modifiers/nullish') as typeof import('../modifiers/nullish');
    return new NullishSchema(this);
  }
```

> Using `require()` inline avoids a circular ESM import (`schema.ts` ⇄ `modifiers/optional.ts`, which imports `Schema`). Since the project builds dual ESM/CJS via tsup, prefer this over top-level `import` here. If `require` is unavailable in the ESM build target, replace with top-level `import type` for types and a lazy dynamic import resolved once as a module-level `let` cache — but try the plain `require` first since tsup's CJS output supports it and the ESM output is bundled (tsup inlines the dependency graph, so the cycle resolves at bundle time either way). Verify with Step 7 before worrying further.

- [ ] **Step 7: Run test to verify it passes**

Run: `npx vitest run src/__tests__/modifiers/optional-nullable.test.ts`
Expected: PASS (3 tests). If a circular-import error appears instead, switch the three methods in `schema.ts` to standard top-level `import { OptionalSchema } from '../modifiers/optional';` etc. — Vitest's module resolution (unlike a naive bundler) tolerates this cycle because `OptionalSchema` only touches `Schema` as a type/superclass reference evaluated after both modules finish loading. Prefer the top-level import if it works; it is simpler.

- [ ] **Step 8: Commit**

```bash
git add src/modifiers/optional.ts src/modifiers/nullable.ts src/modifiers/nullish.ts src/core/schema.ts src/__tests__/modifiers/optional-nullable.test.ts
git commit -m "feat(modifiers): optional/nullable/nullish wrapper schemas"
```

---

### Task 5: `default()` + `catch()` wrappers

**Files:**
- Create: `src/modifiers/default.ts`
- Create: `src/modifiers/catch.ts`
- Modify: `src/core/schema.ts`
- Test: `src/__tests__/modifiers/default-catch.test.ts`

**Interfaces:**
- Consumes: `Schema`, `valid`, `ParseResult` (Tasks 1–2).
- Produces: `DefaultSchema<S>`, `CatchSchema<S>`; `Schema.default(value)`, `.catch(fallback)`.

- [ ] **Step 1: Write the failing test**

```ts
// src/__tests__/modifiers/default-catch.test.ts
import { describe, it, expect } from 'vitest';
import { Schema } from '../../core/schema';
import { valid, INVALID } from '../../core/types';
import type { ParseContext } from '../../core/context';

class TestNumber extends Schema<number> {
  _parse(input: unknown, ctx: ParseContext) {
    if (typeof input !== 'number') {
      ctx.addIssue({ code: 'invalid_type', message: 'Expected number' });
      return INVALID;
    }
    return valid(input);
  }
}

describe('default()/catch() wrappers', () => {
  it('default() substitutes the value only when input is undefined', () => {
    const s = new TestNumber().default(7);
    expect(s.safeParse(undefined)).toEqual({ success: true, data: 7 });
    expect(s.safeParse(5)).toEqual({ success: true, data: 5 });
  });

  it('default() accepts a factory function, called lazily', () => {
    let calls = 0;
    const s = new TestNumber().default(() => { calls++; return 9; });
    expect(s.safeParse(undefined)).toEqual({ success: true, data: 9 });
    expect(s.safeParse(1)).toEqual({ success: true, data: 1 });
    expect(calls).toBe(1); // only invoked when input was actually undefined
  });

  it('catch() substitutes the fallback when the inner parse fails', () => {
    const s = new TestNumber().catch(0);
    expect(s.safeParse('nope')).toEqual({ success: true, data: 0 });
    expect(s.safeParse(5)).toEqual({ success: true, data: 5 });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/__tests__/modifiers/default-catch.test.ts`
Expected: FAIL — `.default is not a function`.

- [ ] **Step 3: Write `src/modifiers/default.ts`**

```ts
import { Schema } from '../core/schema';
import { valid } from '../core/types';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';

export class DefaultSchema<S extends Schema<any, any>> extends Schema<S['_output'], S['_input'] | undefined> {
  constructor(private inner: S, private defaultValue: S['_output'] | (() => S['_output'])) {
    super();
    this._hasAsyncFlag = inner._hasAsync;
  }
  _parse(input: unknown, ctx: ParseContext): ParseResult<S['_output']> {
    const resolved = input === undefined
      ? (typeof this.defaultValue === 'function' ? (this.defaultValue as () => S['_output'])() : this.defaultValue)
      : input;
    return this.inner._parse(resolved, ctx) as ParseResult<S['_output']>;
  }
}
```

- [ ] **Step 4: Write `src/modifiers/catch.ts`**

```ts
import { Schema } from '../core/schema';
import { valid } from '../core/types';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';
import { createRootContext } from '../core/context';

export class CatchSchema<S extends Schema<any, any>> extends Schema<S['_output'], S['_input']> {
  constructor(private inner: S, private fallback: S['_output'] | (() => S['_output'])) {
    super();
    this._hasAsyncFlag = inner._hasAsync;
  }
  _parse(input: unknown, _ctx: ParseContext): ParseResult<S['_output']> {
    // catch() isolates failures into its own sub-context so inner issues never
    // leak into the parent's issue list — only the fallback (or success) does.
    const subCtx = createRootContext(input);
    const result = this.inner._parse(input, subCtx);
    if (result.status === 'invalid' || subCtx.issues.length > 0) {
      const value = typeof this.fallback === 'function' ? (this.fallback as () => S['_output'])() : this.fallback;
      return valid(value);
    }
    return result as ParseResult<S['_output']>;
  }
}
```

- [ ] **Step 5: Add to `src/core/schema.ts`**

```ts
  default(value: Output | (() => Output)): import('../modifiers/default').DefaultSchema<this> {
    const { DefaultSchema } = require('../modifiers/default') as typeof import('../modifiers/default');
    return new DefaultSchema(this, value);
  }
  catch(fallback: Output | (() => Output)): import('../modifiers/catch').CatchSchema<this> {
    const { CatchSchema } = require('../modifiers/catch') as typeof import('../modifiers/catch');
    return new CatchSchema(this, fallback);
  }
```

- [ ] **Step 6: Run test to verify it passes**

Run: `npx vitest run src/__tests__/modifiers/default-catch.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 7: Commit**

```bash
git add src/modifiers/default.ts src/modifiers/catch.ts src/core/schema.ts src/__tests__/modifiers/default-catch.test.ts
git commit -m "feat(modifiers): default/catch wrapper schemas"
```

---

### Task 6: `refine`/`superRefine`/`transform`/`pipe` + `ctx.addIssue`/`ABORT`

**Files:**
- Create: `src/modifiers/transform.ts`
- Create: `src/modifiers/pipe.ts`
- Modify: `src/core/schema.ts` (add `refine`, `superRefine`, `transform`, `pipe`)
- Test: `src/__tests__/modifiers/custom-logic.test.ts`

**Interfaces:**
- Consumes: `Schema`, `ParseResult`, `valid`, `INVALID`, `ABORT` (Tasks 1–2).
- Produces: `TransformSchema<I,O>`, `PipeSchema<I,O>`; `Schema.refine(fn,msg?)`, `.superRefine(fn)`, `.transform(fn)`, `.pipe(target)`.

- [ ] **Step 1: Write the failing test**

```ts
// src/__tests__/modifiers/custom-logic.test.ts
import { describe, it, expect } from 'vitest';
import { Schema } from '../../core/schema';
import { valid, INVALID, ABORT } from '../../core/types';
import type { ParseContext } from '../../core/context';

class TestString extends Schema<string> {
  _parse(input: unknown, ctx: ParseContext) {
    if (typeof input !== 'string') {
      ctx.addIssue({ code: 'invalid_type', message: 'Expected string' });
      return INVALID;
    }
    for (const check of this._checks) {
      if (!check.validate(input, ctx)) {
        ctx.addIssue({ code: check.code, message: check.msg, params: check.params });
      }
    }
    return ctx.issues.length > 0 ? INVALID : valid(input);
  }
}

class TestNumber extends Schema<number> {
  _parse(input: unknown, ctx: ParseContext) {
    if (typeof input !== 'number') {
      ctx.addIssue({ code: 'invalid_type', message: 'Expected number' });
      return INVALID;
    }
    for (const check of this._checks) {
      if (!check.validate(input, ctx)) ctx.addIssue({ code: check.code, message: check.msg });
    }
    return ctx.issues.length > 0 ? INVALID : valid(input);
  }
  positive() { return this._check('numberPositive', (v: number) => v > 0, 'must be positive'); }
}

describe('refine/superRefine/transform/pipe', () => {
  it('refine() adds a custom boolean check', () => {
    const s = new TestString().refine((v) => v.startsWith('a'), 'must start with a');
    expect(s.safeParse('abc')).toEqual({ success: true, data: 'abc' });
    expect(s.safeParse('xyz').success).toBe(false);
  });

  it('superRefine() can push multiple issues via ctx', () => {
    const s = new TestString().superRefine((v, ctx) => {
      if (v.length < 3) ctx.addIssue({ code: 'tooShort', message: 'too short' });
      if (v !== v.toLowerCase()) ctx.addIssue({ code: 'notLower', message: 'not lowercase' });
    });
    const result = s.safeParse('AB');
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues.map((i) => i.code)).toEqual(['tooShort', 'notLower']);
  });

  it('transform() changes the output type; terminal (no further checks of old type)', () => {
    const s = new TestString().transform((v) => v.length);
    expect(s.safeParse('hello')).toEqual({ success: true, data: 5 });
  });

  it('transform() with ctx.ABORT aborts without a value', () => {
    const s = new TestString().transform((v, ctx) => {
      const n = parseInt(v, 10);
      if (Number.isNaN(n)) { ctx.addIssue({ code: 'notNumber', message: 'not a number' }); return ABORT; }
      return n;
    });
    expect(s.safeParse('abc').success).toBe(false);
    expect(s.safeParse('42')).toEqual({ success: true, data: 42 });
  });

  it('pipe() re-validates a transformed value against another schema', () => {
    const s = new TestString().transform((v) => v.length).pipe(new TestNumber().positive());
    expect(s.safeParse('hello')).toEqual({ success: true, data: 5 });
    expect(s.safeParse('').success).toBe(false); // length 0, fails positive()
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/__tests__/modifiers/custom-logic.test.ts`
Expected: FAIL — `.refine is not a function`.

- [ ] **Step 3: Write `src/modifiers/transform.ts`**

```ts
import { Schema } from '../core/schema';
import { valid, INVALID, ABORT } from '../core/types';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';

export type TransformFn<I, O> = (value: I, ctx: ParseContext) => O | typeof ABORT | Promise<O | typeof ABORT>;

export class TransformSchema<I, O> extends Schema<O, I> {
  constructor(private inner: Schema<I, any>, private fn: TransformFn<I, O>) {
    super();
    this._hasAsyncFlag = inner._hasAsync; // sync-ness of fn itself is checked at call time
  }
  _parse(input: unknown, ctx: ParseContext): ParseResult<O> | Promise<ParseResult<O>> {
    const innerResult = this.inner._parse(input, ctx);
    if (innerResult instanceof Promise) {
      return innerResult.then((r) => this._applyTransform(r, ctx));
    }
    return this._applyTransform(innerResult, ctx) as ParseResult<O> | Promise<ParseResult<O>>;
  }
  private _applyTransform(innerResult: ParseResult<I>, ctx: ParseContext): ParseResult<O> | Promise<ParseResult<O>> {
    if (innerResult.status === 'invalid') return INVALID;
    const out = this.fn(innerResult.value, ctx);
    if (out instanceof Promise) {
      this._hasAsyncFlag = true;
      return out.then((resolved) => (resolved === ABORT ? INVALID : valid(resolved as O)));
    }
    return out === ABORT ? INVALID : valid(out as O);
  }
}
```

- [ ] **Step 4: Write `src/modifiers/pipe.ts`**

```ts
import { Schema } from '../core/schema';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';

export class PipeSchema<I, O> extends Schema<O, I> {
  constructor(private source: Schema<I, any>, private target: Schema<O, any>) {
    super();
    this._hasAsyncFlag = source._hasAsync || target._hasAsync;
  }
  _parse(input: unknown, ctx: ParseContext): ParseResult<O> | Promise<ParseResult<O>> {
    const sourceResult = this.source._parse(input, ctx);
    if (sourceResult instanceof Promise) {
      return sourceResult.then((r) => (r.status === 'invalid' ? r : this.target._parse(r.value, ctx))) as Promise<ParseResult<O>>;
    }
    if (sourceResult.status === 'invalid') return sourceResult as ParseResult<O>;
    return this.target._parse(sourceResult.value, ctx) as ParseResult<O> | Promise<ParseResult<O>>;
  }
}
```

- [ ] **Step 5: Add to `src/core/schema.ts`**

```ts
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

  transform<U>(fn: import('../modifiers/transform').TransformFn<Output, U>): import('../modifiers/transform').TransformSchema<Output, U> {
    const { TransformSchema } = require('../modifiers/transform') as typeof import('../modifiers/transform');
    return new TransformSchema(this, fn);
  }

  pipe<U>(target: Schema<U, any>): import('../modifiers/pipe').PipeSchema<Output, U> {
    const { PipeSchema } = require('../modifiers/pipe') as typeof import('../modifiers/pipe');
    return new PipeSchema(this, target);
  }
```

> `superRefine`'s check returns `true`/`false` purely to fit the generic `_check` loop shape used by leaf schemas (Task 7+); since it already calls `ctx.addIssue` itself for each problem, the generic loop in `StringSchema`/`NumberSchema` etc. (built in Phase 2) must be written to **not** also call `ctx.addIssue` when `check.code === 'superRefine'` and the validate function returned `false` — it already reported. Phase 2 leaf schemas' `_parse` loop must special-case this: `if (!ok && check.code !== 'superRefine') ctx.addIssue(...)`. Call this out explicitly in Task 7's generic check-running helper.

- [ ] **Step 6: Run test to verify it passes**

Run: `npx vitest run src/__tests__/modifiers/custom-logic.test.ts`
Expected: PASS (5 tests).

- [ ] **Step 7: Commit**

```bash
git add src/modifiers/transform.ts src/modifiers/pipe.ts src/core/schema.ts src/__tests__/modifiers/custom-logic.test.ts
git commit -m "feat(modifiers): refine/superRefine/transform/pipe"
```

---

## Phase 2 — Primitive schemas

> **Shared helper introduced here:** every leaf schema (`StringSchema`, `NumberSchema`, …) runs the
> same "type-check, then run checks, collect all issues" loop. Task 7 extracts it once as
> `runChecks(checks, value, ctx)` in `src/core/run-checks.ts` so Tasks 8–11 reuse it instead of
> duplicating the loop.

### Task 7: `runChecks` helper + `StringSchema` (type-check, mutators, full validator table)

**Files:**
- Create: `src/core/run-checks.ts`
- Create: `src/schemas/string.ts`
- Create: `src/validators/string.ts` (ports the string predicates from v3 `Validators.ts`/`constants/index.ts` unchanged)
- Test: `src/__tests__/schemas/string.test.ts`

**Interfaces:**
- Consumes: `Check`, `Schema` (Task 2), `ParseResult`/`valid`/`INVALID` (Task 1).
- Produces: `runChecks(checks, value, ctx)`; `class StringSchema extends Schema<string>`; factory `string()`.

- [ ] **Step 1: Write `src/core/run-checks.ts`**

```ts
import type { ParseContext } from './context';
import type { Check } from './schema';

/**
 * Runs every check against `value`, reporting issues via `ctx.addIssue` for any that fail —
 * except `superRefine` checks, which report through `ctx` themselves (see schema.ts comment).
 * Honors `ctx.criteriaMode === 'firstError'` by stopping at the first failing check.
 * Returns `true` if every check passed.
 */
export function runChecks(checks: Check[], value: unknown, ctx: ParseContext): boolean {
  let allOk = true;
  for (const check of checks) {
    const ok = check.validate(value, ctx);
    if (ok instanceof Promise) {
      throw new Error('[vali-valid] Async check reached the sync runChecks(); use runChecksAsync().');
    }
    if (!ok) {
      allOk = false;
      if (check.code !== 'superRefine') {
        ctx.addIssue({ code: check.code, message: check.msg, params: check.params });
      }
      if (ctx.criteriaMode === 'firstError') return false;
    }
  }
  return allOk;
}

export async function runChecksAsync(checks: Check[], value: unknown, ctx: ParseContext): Promise<boolean> {
  let allOk = true;
  for (const check of checks) {
    const ok = await check.validate(value, ctx);
    if (!ok) {
      allOk = false;
      if (check.code !== 'superRefine') {
        ctx.addIssue({ code: check.code, message: check.msg, params: check.params });
      }
      if (ctx.criteriaMode === 'firstError') return false;
    }
  }
  return allOk;
}
```

- [ ] **Step 2: Write `src/validators/string.ts`** — port predicates unchanged from v3

Copy the following functions **verbatim** (same regex, same logic) from the current
`src/validation/Validators.ts` / `src/constants/index.ts` (read them first to get the exact current
bodies — do not reinvent): `validateRequired`, `validateMinLength`, `validateMaxLength`,
`validateExactLength`, `validateEmail`, `validateUrl`, `validateAlpha`, `validateAlphaNumeric`,
`validateAlphaDash`, `validateLowerCase`, `validateUpperCase`, `validateNoWhitespace`,
`validateNotEmpty`, `validateContains`, `validateStartsWith`, `validateEndsWith`, `validateSlug`,
`validatePasswordStrength`, `validateHexColor`, `validateIPv4`, `validateIPv6`, `validateUUID`,
`validateJson`, `validatePhone`, `validateCreditCard`, `validateNoHTML`, `validateIBAN`,
`validatePostalCode`, `validateSemVer`, `validateBase64`, `validateMACAddress`, `validateDataURI`,
`validateMimeType`, `validateJWT`, `validateDigitsOnly`.

```ts
// src/validators/string.ts
// Predicates ported unchanged from v3 src/validation/Validators.ts — same algorithms/regex.
export function validateRequired(value: unknown): boolean { /* ...copy exact v3 body... */ return value !== undefined && value !== null && value !== ''; }
export function validateMinLength(value: unknown, min: number): boolean { /* ...copy exact v3 body... */ return typeof value === 'string' && value.length >= min; }
export function validateEmail(value: unknown): boolean { /* ...copy exact v3 body (same regex)... */ return typeof value === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value); }
// ... continue for every function listed above, copying the v3 implementation verbatim.
```

> This step is mechanical copy-paste, not a rewrite — go to `src/validation/Validators.ts`, find each
> named function, and move its body here unchanged. The placeholder bodies shown are illustrative only;
> replace them with the real v3 implementations.

- [ ] **Step 3: Write the failing test**

```ts
// src/__tests__/schemas/string.test.ts
import { describe, it, expect } from 'vitest';
import { string } from '../../schemas/string';

describe('StringSchema', () => {
  it('rejects non-strings', () => {
    expect(string().safeParse(5).success).toBe(false);
  });

  it('email() check', () => {
    expect(string().email().safeParse('a@b.com')).toEqual({ success: true, data: 'a@b.com' });
    expect(string().email().safeParse('nope').success).toBe(false);
  });

  it('minLength()/maxLength() checks carry params for i18n', () => {
    const result = string().minLength(3).safeParse('ab');
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0].params).toEqual({ min: 3 });
  });

  it('mutators trim()/toLowerCase() run before checks, same type', () => {
    expect(string().trim().minLength(3).safeParse('  ab  ').success).toBe(false); // trimmed to 'ab', len 2
    expect(string().toLowerCase().safeParse('ABC')).toEqual({ success: true, data: 'abc' });
  });

  it.each([
    ['url', 'https://x.com', 'not a url'],
    ['alpha', 'abc', '123'],
    ['uuid', '123e4567-e89b-12d3-a456-426614174000', 'nope'],
    ['iban', 'DE89370400440532013000', 'nope'],
  ] as const)('%s() check accepts valid, rejects invalid', (method, validValue, invalidValue) => {
    const s = (string() as any)[method]();
    expect(s.safeParse(validValue).success).toBe(true);
    expect(s.safeParse(invalidValue).success).toBe(false);
  });
});
```

- [ ] **Step 4: Run test to verify it fails**

Run: `npx vitest run src/__tests__/schemas/string.test.ts`
Expected: FAIL — `../../schemas/string` not found.

- [ ] **Step 5: Write `src/schemas/string.ts`**

```ts
import { Schema } from '../core/schema';
import { valid, INVALID } from '../core/types';
import { runChecks } from '../core/run-checks';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';
import * as v from '../validators/string';

export class StringSchema extends Schema<string> {
  private _mutators: Array<(s: string) => string> = [];

  _parse(input: unknown, ctx: ParseContext): ParseResult<string> {
    if (typeof input !== 'string') {
      ctx.addIssue({ code: 'invalid_type', message: 'Expected string' });
      return INVALID;
    }
    const mutated = this._mutators.reduce((acc, m) => m(acc), input);
    return runChecks(this._checks, mutated, ctx) ? valid(mutated) : INVALID;
  }

  // ─── mutators (same-type, run before checks) ──────────────────────────
  trim(): this { this._mutators.push((s) => s.trim()); return this; }
  toLowerCase(): this { this._mutators.push((s) => s.toLowerCase()); return this; }
  toUpperCase(): this { this._mutators.push((s) => s.toUpperCase()); return this; }

  // ─── built-in checks — table of (method, code, predicate, params) ─────
  required(msg?: string) { return this._check('required', v.validateRequired, msg); }
  minLength(min: number, msg?: string) { return this._check('minLength', (val) => v.validateMinLength(val, min), msg, { min }); }
  maxLength(max: number, msg?: string) { return this._check('maxLength', (val) => v.validateMaxLength(val, max), msg, { max }); }
  exactLength(n: number, msg?: string) { return this._check('exactLength', (val) => v.validateExactLength(val, n), msg, { n }); }
  email(msg?: string) { return this._check('email', v.validateEmail, msg); }
  url(msg?: string) { return this._check('url', v.validateUrl, msg); }
  alpha(msg?: string) { return this._check('alpha', v.validateAlpha, msg); }
  alphaNumeric(msg?: string) { return this._check('alphaNumeric', v.validateAlphaNumeric, msg); }
  alphaDash(msg?: string) { return this._check('alphaDash', v.validateAlphaDash, msg); }
  lowerCase(msg?: string) { return this._check('lowerCase', v.validateLowerCase, msg); }
  upperCase(msg?: string) { return this._check('upperCase', v.validateUpperCase, msg); }
  noWhitespace(msg?: string) { return this._check('noWhitespace', v.validateNoWhitespace, msg); }
  notEmpty(msg?: string) { return this._check('notEmpty', v.validateNotEmpty, msg); }
  contains(needle: string, msg?: string) { return this._check('contains', (val) => v.validateContains(val, needle), msg, { needle }); }
  startsWith(prefix: string, msg?: string) { return this._check('startsWith', (val) => v.validateStartsWith(val, prefix), msg, { prefix }); }
  endsWith(suffix: string, msg?: string) { return this._check('endsWith', (val) => v.validateEndsWith(val, suffix), msg, { suffix }); }
  slug(msg?: string) { return this._check('slug', v.validateSlug, msg); }
  passwordStrength(msg?: string) { return this._check('passwordStrength', v.validatePasswordStrength, msg); }
  hexColor(msg?: string) { return this._check('hexColor', v.validateHexColor, msg); }
  ipv4(msg?: string) { return this._check('ipv4', v.validateIPv4, msg); }
  ipv6(msg?: string) { return this._check('ipv6', v.validateIPv6, msg); }
  uuid(version?: 1 | 3 | 4 | 5, msg?: string) { return this._check('uuid', (val) => v.validateUUID(val, version), msg, { version }); }
  json(msg?: string) { return this._check('json', v.validateJson, msg); }
  phone(msg?: string) { return this._check('phone', v.validatePhone, msg); }
  creditCard(msg?: string) { return this._check('creditCard', v.validateCreditCard, msg); }
  noHTML(msg?: string) { return this._check('noHTML', v.validateNoHTML, msg); }
  iban(msg?: string) { return this._check('iban', v.validateIBAN, msg); }
  postalCode(country: string, msg?: string) { return this._check('postalCode', (val) => v.validatePostalCode(val, country), msg, { country }); }
  semVer(msg?: string) { return this._check('semVer', v.validateSemVer, msg); }
  base64(msg?: string) { return this._check('base64', v.validateBase64, msg); }
  macAddress(msg?: string) { return this._check('macAddress', v.validateMACAddress, msg); }
  dataURI(msg?: string) { return this._check('dataURI', v.validateDataURI, msg); }
  mimeType(allowed: string[], msg?: string) { return this._check('mimeType', (val) => v.validateMimeType(val, allowed), msg, { allowed }); }
  jwt(msg?: string) { return this._check('jwt', v.validateJWT, msg); }
  digitsOnly(msg?: string) { return this._check('digitsOnly', v.validateDigitsOnly, msg); }
  pattern(re: RegExp, msg?: string) { return this._check('pattern', (val) => re.test(val), msg); }

  check(name: string, ...args: unknown[]): this {
    const { RULE_REGISTRY } = require('../registry/rule-registry') as typeof import('../registry/rule-registry');
    const entry = RULE_REGISTRY.get(name);
    if (!entry) throw new Error(`[vali-valid] Unknown validator "${name}". Did you forget to call registerValidator()?`);
    if (entry.asyncFn) {
      return this._checkAsync(name, (val) => entry.asyncFn!(val, ...args), undefined, { args });
    }
    return this._check(name, (val) => entry.fn!(val, ...args), undefined, { args });
  }
}

export function string(): StringSchema {
  return new StringSchema();
}
```

> `check()`'s `require('../registry/rule-registry')` reference does not exist yet — it is built in
> Task 21 (Phase 5). For this task, stub a minimal `src/registry/rule-registry.ts` exporting an empty
> `RULE_REGISTRY = new Map()` so `string.ts` compiles; Task 21 will flesh it out without touching this
> file again (the method signature here already matches Task 21's interface).

- [ ] **Step 6: Create the stub `src/registry/rule-registry.ts`**

```ts
export interface RuleEntry {
  fn?: (value: unknown, ...args: any[]) => boolean;
  asyncFn?: (value: unknown, ...args: any[]) => Promise<boolean>;
  group?: 'string' | 'number' | 'date' | 'array' | 'any';
}
export const RULE_REGISTRY = new Map<string, RuleEntry>();
```

- [ ] **Step 7: Run test to verify it passes**

Run: `npx vitest run src/__tests__/schemas/string.test.ts`
Expected: PASS (5 tests, including the 4 `it.each` cases).

- [ ] **Step 8: Commit**

```bash
git add src/core/run-checks.ts src/validators/string.ts src/schemas/string.ts src/registry/rule-registry.ts src/__tests__/schemas/string.test.ts
git commit -m "feat(schemas): StringSchema with full validator table + runChecks helper"
```

---

### Task 8: `NumberSchema` (full validator table)

**Files:**
- Create: `src/schemas/number.ts`
- Create: `src/validators/number.ts` (ports numeric predicates from v3 unchanged)
- Test: `src/__tests__/schemas/number.test.ts`

**Interfaces:**
- Consumes: `runChecks` (Task 7), `Schema` (Task 2).
- Produces: `class NumberSchema extends Schema<number>`; factory `number()`.

- [ ] **Step 1: Port predicates into `src/validators/number.ts`** — copy verbatim from v3:
`validateNumberRange`, `validateNumberPositive`, `validateNumberNegative`, `validateInteger`,
`validateMultipleOf`, `validateGreaterThan`, `validateLessThan`, `validateGreaterThanOrEqual`,
`validateLessThanOrEqual`, `validatePrecision`, `validateFinite`, `validatePort`.

- [ ] **Step 2: Write the failing test**

```ts
// src/__tests__/schemas/number.test.ts
import { describe, it, expect } from 'vitest';
import { number } from '../../schemas/number';

describe('NumberSchema', () => {
  it('rejects non-numbers and NaN', () => {
    expect(number().safeParse('5').success).toBe(false);
    expect(number().safeParse(NaN).success).toBe(false);
  });

  it('int()/positive()/multipleOf() checks', () => {
    expect(number().int().safeParse(5)).toEqual({ success: true, data: 5 });
    expect(number().int().safeParse(5.5).success).toBe(false);
    expect(number().positive().safeParse(-1).success).toBe(false);
    expect(number().multipleOf(5).safeParse(10)).toEqual({ success: true, data: 10 });
  });

  it('numberRange() carries min/max params', () => {
    const r = number().numberRange(1, 10).safeParse(20);
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0].params).toEqual({ min: 1, max: 10 });
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `npx vitest run src/__tests__/schemas/number.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 4: Write `src/schemas/number.ts`**

```ts
import { Schema } from '../core/schema';
import { valid, INVALID } from '../core/types';
import { runChecks } from '../core/run-checks';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';
import * as v from '../validators/number';

export class NumberSchema extends Schema<number> {
  _parse(input: unknown, ctx: ParseContext): ParseResult<number> {
    if (typeof input !== 'number' || Number.isNaN(input)) {
      ctx.addIssue({ code: 'invalid_type', message: 'Expected number' });
      return INVALID;
    }
    return runChecks(this._checks, input, ctx) ? valid(input) : INVALID;
  }

  int(msg?: string) { return this._check('integer', v.validateInteger, msg); }
  positive(msg?: string) { return this._check('numberPositive', v.validateNumberPositive, msg); }
  negative(msg?: string) { return this._check('numberNegative', v.validateNumberNegative, msg); }
  multipleOf(n: number, msg?: string) { return this._check('multipleOf', (val) => v.validateMultipleOf(val, n), msg, { n }); }
  numberRange(min: number, max: number, msg?: string) { return this._check('numberRange', (val) => v.validateNumberRange(val, min, max), msg, { min, max }); }
  greaterThan(n: number, msg?: string) { return this._check('greaterThan', (val) => v.validateGreaterThan(val, n), msg, { n }); }
  lessThan(n: number, msg?: string) { return this._check('lessThan', (val) => v.validateLessThan(val, n), msg, { n }); }
  greaterThanOrEqual(n: number, msg?: string) { return this._check('greaterThanOrEqual', (val) => v.validateGreaterThanOrEqual(val, n), msg, { n }); }
  lessThanOrEqual(n: number, msg?: string) { return this._check('lessThanOrEqual', (val) => v.validateLessThanOrEqual(val, n), msg, { n }); }
  precision(n: number, msg?: string) { return this._check('precision', (val) => v.validatePrecision(val, n), msg, { n }); }
  finite(msg?: string) { return this._check('finite', v.validateFinite, msg); }
  port(msg?: string) { return this._check('port', v.validatePort, msg); }

  check(name: string, ...args: unknown[]): this {
    const { RULE_REGISTRY } = require('../registry/rule-registry') as typeof import('../registry/rule-registry');
    const entry = RULE_REGISTRY.get(name);
    if (!entry) throw new Error(`[vali-valid] Unknown validator "${name}".`);
    return this._check(name, (val) => entry.fn!(val, ...args), undefined, { args });
  }
}

export function number(): NumberSchema {
  return new NumberSchema();
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run src/__tests__/schemas/number.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 6: Commit**

```bash
git add src/schemas/number.ts src/validators/number.ts src/__tests__/schemas/number.test.ts
git commit -m "feat(schemas): NumberSchema with full validator table"
```

---

### Task 9: `BooleanSchema`, `DateSchema`, `BigIntSchema`

**Files:**
- Create: `src/schemas/boolean.ts`
- Create: `src/schemas/date.ts`
- Create: `src/schemas/bigint.ts`
- Create: `src/validators/date.ts` (ports date predicates from v3 unchanged)
- Test: `src/__tests__/schemas/boolean-date-bigint.test.ts`

**Interfaces:**
- Consumes: `runChecks`, `Schema` (Tasks 2, 7).
- Produces: `BooleanSchema`/`boolean()`, `DateSchema`/`date()`, `BigIntSchema`/`bigint()`.

- [ ] **Step 1: Port predicates into `src/validators/date.ts`** — copy verbatim from v3:
`validateDateFormat`, `validateMinDate`, `validateMaxDate`, `validateFutureDate`, `validatePastDate`,
`validateDateAfter`, `validateDateBefore`, `validateTime`.

- [ ] **Step 2: Write the failing test**

```ts
// src/__tests__/schemas/boolean-date-bigint.test.ts
import { describe, it, expect } from 'vitest';
import { boolean } from '../../schemas/boolean';
import { date } from '../../schemas/date';
import { bigint } from '../../schemas/bigint';

describe('BooleanSchema', () => {
  it('accepts only real booleans (no coercion here — see coerce.boolean in Phase 3)', () => {
    expect(boolean().safeParse(true)).toEqual({ success: true, data: true });
    expect(boolean().safeParse('true').success).toBe(false);
  });
});

describe('DateSchema', () => {
  it('accepts Date instances, rejects strings/invalid dates', () => {
    const d = new Date('2026-01-01');
    expect(date().safeParse(d)).toEqual({ success: true, data: d });
    expect(date().safeParse('2026-01-01').success).toBe(false);
    expect(date().safeParse(new Date('invalid')).success).toBe(false);
  });
  it('futureDate()/pastDate() checks', () => {
    const future = new Date(Date.now() + 86400000);
    expect(date().futureDate().safeParse(future).success).toBe(true);
  });
});

describe('BigIntSchema', () => {
  it('accepts only bigint', () => {
    expect(bigint().safeParse(10n)).toEqual({ success: true, data: 10n });
    expect(bigint().safeParse(10).success).toBe(false);
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `npx vitest run src/__tests__/schemas/boolean-date-bigint.test.ts`
Expected: FAIL — modules not found.

- [ ] **Step 4: Write `src/schemas/boolean.ts`**

```ts
import { Schema } from '../core/schema';
import { valid, INVALID } from '../core/types';
import { runChecks } from '../core/run-checks';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';

export class BooleanSchema extends Schema<boolean> {
  _parse(input: unknown, ctx: ParseContext): ParseResult<boolean> {
    if (typeof input !== 'boolean') {
      ctx.addIssue({ code: 'invalid_type', message: 'Expected boolean' });
      return INVALID;
    }
    return runChecks(this._checks, input, ctx) ? valid(input) : INVALID;
  }
}

export function boolean(): BooleanSchema {
  return new BooleanSchema();
}
```

- [ ] **Step 5: Write `src/schemas/date.ts`**

```ts
import { Schema } from '../core/schema';
import { valid, INVALID } from '../core/types';
import { runChecks } from '../core/run-checks';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';
import * as v from '../validators/date';

export class DateSchema extends Schema<Date> {
  _parse(input: unknown, ctx: ParseContext): ParseResult<Date> {
    if (!(input instanceof Date) || Number.isNaN(input.getTime())) {
      ctx.addIssue({ code: 'invalid_type', message: 'Expected a valid Date' });
      return INVALID;
    }
    return runChecks(this._checks, input, ctx) ? valid(input) : INVALID;
  }

  minDate(min: Date, msg?: string) { return this._check('minDate', (val) => v.validateMinDate(val, min), msg, { min }); }
  maxDate(max: Date, msg?: string) { return this._check('maxDate', (val) => v.validateMaxDate(val, max), msg, { max }); }
  futureDate(msg?: string) { return this._check('futureDate', v.validateFutureDate, msg); }
  pastDate(msg?: string) { return this._check('pastDate', v.validatePastDate, msg); }
  dateAfter(ref: Date, msg?: string) { return this._check('dateAfter', (val) => v.validateDateAfter(val, ref), msg, { ref }); }
  dateBefore(ref: Date, msg?: string) { return this._check('dateBefore', (val) => v.validateDateBefore(val, ref), msg, { ref }); }
}

export function date(): DateSchema {
  return new DateSchema();
}
```

- [ ] **Step 6: Write `src/schemas/bigint.ts`**

```ts
import { Schema } from '../core/schema';
import { valid, INVALID } from '../core/types';
import { runChecks } from '../core/run-checks';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';

export class BigIntSchema extends Schema<bigint> {
  _parse(input: unknown, ctx: ParseContext): ParseResult<bigint> {
    if (typeof input !== 'bigint') {
      ctx.addIssue({ code: 'invalid_type', message: 'Expected bigint' });
      return INVALID;
    }
    return runChecks(this._checks, input, ctx) ? valid(input) : INVALID;
  }
}

export function bigint(): BigIntSchema {
  return new BigIntSchema();
}
```

- [ ] **Step 7: Run test to verify it passes**

Run: `npx vitest run src/__tests__/schemas/boolean-date-bigint.test.ts`
Expected: PASS (4 tests).

> Note: `DateSchema._parse` expects `input instanceof Date` — raw strings are rejected by design (per
> spec §1.4, `date` is a primitive, not a parser). String→Date conversion is `coerce.date()`
> (Phase 3, Task 13).

- [ ] **Step 8: Commit**

```bash
git add src/schemas/boolean.ts src/schemas/date.ts src/schemas/bigint.ts src/validators/date.ts src/__tests__/schemas/boolean-date-bigint.test.ts
git commit -m "feat(schemas): BooleanSchema, DateSchema, BigIntSchema"
```

---

### Task 10: `literal`, `enum`, `nativeEnum`

**Files:**
- Create: `src/schemas/literal.ts`
- Create: `src/schemas/enum.ts`
- Create: `src/schemas/native-enum.ts`
- Test: `src/__tests__/schemas/literal-enum.test.ts`

**Interfaces:**
- Consumes: `Schema`, `valid`, `INVALID` (Tasks 1–2).
- Produces: `LiteralSchema<T>`/`literal(v)`, `EnumSchema<T>`/`enumSchema(values)`, `NativeEnumSchema<T>`/`nativeEnum(e)`.

- [ ] **Step 1: Write the failing test**

```ts
// src/__tests__/schemas/literal-enum.test.ts
import { describe, it, expect } from 'vitest';
import { literal } from '../../schemas/literal';
import { enumSchema } from '../../schemas/enum';
import { nativeEnum } from '../../schemas/native-enum';

enum Role { Admin = 'ADMIN', User = 'USER' }

describe('literal/enum/nativeEnum', () => {
  it('literal() accepts only the exact value', () => {
    const s = literal('admin');
    expect(s.safeParse('admin')).toEqual({ success: true, data: 'admin' });
    expect(s.safeParse('user').success).toBe(false);
  });

  it('enumSchema() accepts only listed string values', () => {
    const s = enumSchema(['a', 'b'] as const);
    expect(s.safeParse('a')).toEqual({ success: true, data: 'a' });
    expect(s.safeParse('c').success).toBe(false);
  });

  it('nativeEnum() accepts only TS enum values', () => {
    const s = nativeEnum(Role);
    expect(s.safeParse(Role.Admin)).toEqual({ success: true, data: Role.Admin });
    expect(s.safeParse('NOPE').success).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/__tests__/schemas/literal-enum.test.ts`
Expected: FAIL — modules not found.

- [ ] **Step 3: Write `src/schemas/literal.ts`**

```ts
import { Schema } from '../core/schema';
import { valid, INVALID } from '../core/types';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';

export class LiteralSchema<T extends string | number | boolean> extends Schema<T> {
  constructor(private literalValue: T) { super(); }
  _parse(input: unknown, ctx: ParseContext): ParseResult<T> {
    if (input !== this.literalValue) {
      ctx.addIssue({ code: 'literal', message: `Expected literal value ${JSON.stringify(this.literalValue)}`, params: { expected: this.literalValue } });
      return INVALID;
    }
    return valid(input as T);
  }
}

export function literal<T extends string | number | boolean>(value: T): LiteralSchema<T> {
  return new LiteralSchema(value);
}
```

- [ ] **Step 4: Write `src/schemas/enum.ts`**

```ts
import { Schema } from '../core/schema';
import { valid, INVALID } from '../core/types';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';

export class EnumSchema<T extends readonly string[]> extends Schema<T[number]> {
  constructor(private values: T) { super(); }
  _parse(input: unknown, ctx: ParseContext): ParseResult<T[number]> {
    if (typeof input !== 'string' || !this.values.includes(input)) {
      ctx.addIssue({ code: 'enum', message: `Expected one of: ${this.values.join(', ')}`, params: { options: this.values } });
      return INVALID;
    }
    return valid(input as T[number]);
  }
}

export function enumSchema<T extends readonly string[]>(values: T): EnumSchema<T> {
  return new EnumSchema(values);
}
```

- [ ] **Step 5: Write `src/schemas/native-enum.ts`**

```ts
import { Schema } from '../core/schema';
import { valid, INVALID } from '../core/types';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';

export class NativeEnumSchema<T extends Record<string, string | number>> extends Schema<T[keyof T]> {
  private valuesSet: Set<string | number>;
  constructor(private enumObj: T) {
    super();
    this.valuesSet = new Set(Object.values(enumObj));
  }
  _parse(input: unknown, ctx: ParseContext): ParseResult<T[keyof T]> {
    if (typeof input !== 'string' && typeof input !== 'number') {
      ctx.addIssue({ code: 'nativeEnum', message: 'Expected a valid enum value' });
      return INVALID;
    }
    if (!this.valuesSet.has(input)) {
      ctx.addIssue({ code: 'nativeEnum', message: 'Expected a valid enum value', params: { options: Array.from(this.valuesSet) } });
      return INVALID;
    }
    return valid(input as T[keyof T]);
  }
}

export function nativeEnum<T extends Record<string, string | number>>(enumObj: T): NativeEnumSchema<T> {
  return new NativeEnumSchema(enumObj);
}
```

- [ ] **Step 6: Run test to verify it passes**

Run: `npx vitest run src/__tests__/schemas/literal-enum.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 7: Commit**

```bash
git add src/schemas/literal.ts src/schemas/enum.ts src/schemas/native-enum.ts src/__tests__/schemas/literal-enum.test.ts
git commit -m "feat(schemas): literal/enum/nativeEnum"
```

---

### Task 11: `brand()` + `readonly()` modifiers

**Files:**
- Create: `src/modifiers/brand.ts`
- Modify: `src/core/schema.ts` (add `brand<B>()`, `readonly()`)
- Test: `src/__tests__/modifiers/brand-readonly.test.ts`

**Interfaces:**
- Consumes: `Schema` (Task 2).
- Produces: `Brand<T,B>` type; `Schema.brand<B>()`, `Schema.readonly()`.

- [ ] **Step 1: Write the failing test**

```ts
// src/__tests__/modifiers/brand-readonly.test.ts
import { describe, it, expect, expectTypeOf } from 'vitest';
import { number } from '../../schemas/number';
import { string } from '../../schemas/string';
import type { vv } from '../../index';

describe('brand()/readonly()', () => {
  it('brand() does not change runtime behavior', () => {
    const UserId = number().int().brand<'UserId'>();
    expect(UserId.safeParse(5)).toEqual({ success: true, data: 5 });
    expect(UserId.safeParse(-1.5).success).toBe(false);
  });

  it('readonly() does not change runtime behavior', () => {
    const s = string().readonly();
    expect(s.safeParse('x')).toEqual({ success: true, data: 'x' });
  });

  it('brand() changes the inferred type (compile-time check)', () => {
    const UserId = number().brand<'UserId'>();
    type T = vv.infer<typeof UserId>;
    expectTypeOf<T>().not.toEqualTypeOf<number>();
  });
});
```

> The third test references `vv.infer` and `src/index.ts`, built in Task 32 (Phase 10). Until then,
> comment out that single `it(...)` block (leave the first two active) — re-enable it in Task 32's
> checklist as a cross-reference (note it there explicitly). Do not delete it.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/__tests__/modifiers/brand-readonly.test.ts`
Expected: FAIL — `.brand is not a function`.

- [ ] **Step 3: Write `src/modifiers/brand.ts`**

```ts
declare const __brand: unique symbol;
export type Brand<T, B extends string> = T & { readonly [__brand]: B };
```

- [ ] **Step 4: Add to `src/core/schema.ts`**

```ts
  brand<B extends string>(): Schema<import('../modifiers/brand').Brand<Output, B>, Input> {
    return this as unknown as Schema<import('../modifiers/brand').Brand<Output, B>, Input>;
  }

  readonly(): Schema<Readonly<Output>, Input> {
    return this as unknown as Schema<Readonly<Output>, Input>;
  }
```

> Both are phantom-only: no new wrapper instance, no runtime behavior change — just an `as unknown as`
> cast to a differently-shaped type. This is intentional (spec §3.3): brand/readonly exist purely at
> the type level.

- [ ] **Step 5: Run test to verify it passes** (first two tests; third commented out per Step 1 note)

Run: `npx vitest run src/__tests__/modifiers/brand-readonly.test.ts`
Expected: PASS (2 tests, 1 skipped/commented).

- [ ] **Step 6: Commit**

```bash
git add src/modifiers/brand.ts src/core/schema.ts src/__tests__/modifiers/brand-readonly.test.ts
git commit -m "feat(modifiers): brand/readonly phantom-type modifiers"
```

---

## Phase 3 — Coercion and transform pipeline integration

### Task 12: `preprocess()` factory

**Files:**
- Create: `src/modifiers/preprocess.ts`
- Test: `src/__tests__/modifiers/preprocess.test.ts`

**Interfaces:**
- Consumes: `Schema` (Task 2).
- Produces: `preprocess(fn, schema)` factory; `PreprocessSchema<O>`.

- [ ] **Step 1: Write the failing test**

```ts
// src/__tests__/modifiers/preprocess.test.ts
import { describe, it, expect } from 'vitest';
import { preprocess } from '../../modifiers/preprocess';
import { number } from '../../schemas/number';

describe('preprocess()', () => {
  it('transforms the raw input before the wrapped schema parses it', () => {
    const s = preprocess((input) => (typeof input === 'string' ? input.trim() : input), number());
    expect(s.safeParse(' ' as any).success).toBe(false); // trimmed to '', not a number — still rejected by NumberSchema
  });

  it('is useful for normalizing messy input shapes', () => {
    const s = preprocess((input: any) => (Array.isArray(input) ? input[0] : input), number());
    expect(s.safeParse([5] as any)).toEqual({ success: true, data: 5 });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/__tests__/modifiers/preprocess.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Write `src/modifiers/preprocess.ts`**

```ts
import { Schema } from '../core/schema';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';

export class PreprocessSchema<O> extends Schema<O, unknown> {
  constructor(private fn: (input: unknown) => unknown, private inner: Schema<O, any>) {
    super();
    this._hasAsyncFlag = inner._hasAsync;
  }
  _parse(input: unknown, ctx: ParseContext): ParseResult<O> | Promise<ParseResult<O>> {
    return this.inner._parse(this.fn(input), ctx) as ParseResult<O> | Promise<ParseResult<O>>;
  }
}

export function preprocess<O>(fn: (input: unknown) => unknown, schema: Schema<O, any>): PreprocessSchema<O> {
  return new PreprocessSchema(fn, schema);
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/__tests__/modifiers/preprocess.test.ts`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add src/modifiers/preprocess.ts src/__tests__/modifiers/preprocess.test.ts
git commit -m "feat(modifiers): preprocess factory"
```

---

### Task 13: `coerce.number/string/date/boolean` — intelligent coercion

**Files:**
- Create: `src/coerce/index.ts`
- Test: `src/__tests__/coerce/coerce.test.ts`

**Interfaces:**
- Consumes: `Schema`, `valid`, `INVALID` (Tasks 1–2).
- Produces: `coerce.number()`, `coerce.string()`, `coerce.date()`, `coerce.boolean()` — each `Schema<T, unknown>`.

- [ ] **Step 1: Write the failing test**

```ts
// src/__tests__/coerce/coerce.test.ts
import { describe, it, expect } from 'vitest';
import { coerce } from '../../coerce/index';

describe('coerce.*', () => {
  it('coerce.number() converts and rejects empty/NaN', () => {
    expect(coerce.number().safeParse('42')).toEqual({ success: true, data: 42 });
    expect(coerce.number().safeParse('').success).toBe(false);
    expect(coerce.number().safeParse('abc').success).toBe(false);
  });

  it('coerce.string() stringifies', () => {
    expect(coerce.string().safeParse(42)).toEqual({ success: true, data: '42' });
  });

  it('coerce.date() parses valid date strings, rejects invalid', () => {
    const r = coerce.date().safeParse('2026-01-01');
    expect(r.success).toBe(true);
    expect(coerce.date().safeParse('not-a-date').success).toBe(false);
  });

  it('coerce.boolean() uses intelligent string mapping — "false" stays false (unlike Zod)', () => {
    expect(coerce.boolean().safeParse('true')).toEqual({ success: true, data: true });
    expect(coerce.boolean().safeParse('false')).toEqual({ success: true, data: false });
    expect(coerce.boolean().safeParse('1')).toEqual({ success: true, data: true });
    expect(coerce.boolean().safeParse('0')).toEqual({ success: true, data: false });
    expect(coerce.boolean().safeParse('yes')).toEqual({ success: true, data: true });
    expect(coerce.boolean().safeParse('no')).toEqual({ success: true, data: false });
    expect(coerce.boolean().safeParse('on')).toEqual({ success: true, data: true });
    expect(coerce.boolean().safeParse('off')).toEqual({ success: true, data: false });
    expect(coerce.boolean().safeParse('')).toEqual({ success: true, data: false });
    expect(coerce.boolean().safeParse('maybe').success).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/__tests__/coerce/coerce.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Write `src/coerce/index.ts`**

```ts
import { Schema } from '../core/schema';
import { valid, INVALID } from '../core/types';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';

class CoerceNumberSchema extends Schema<number, unknown> {
  _parse(input: unknown, ctx: ParseContext): ParseResult<number> {
    const n = Number(input);
    if (input === '' || Number.isNaN(n)) {
      ctx.addIssue({ code: 'coerceNumber', message: 'Cannot coerce to a number' });
      return INVALID;
    }
    return valid(n);
  }
}

class CoerceStringSchema extends Schema<string, unknown> {
  _parse(input: unknown, _ctx: ParseContext): ParseResult<string> {
    return valid(String(input));
  }
}

class CoerceDateSchema extends Schema<Date, unknown> {
  _parse(input: unknown, ctx: ParseContext): ParseResult<Date> {
    const d = new Date(input as any);
    if (Number.isNaN(d.getTime())) {
      ctx.addIssue({ code: 'coerceDate', message: 'Cannot coerce to a valid Date' });
      return INVALID;
    }
    return valid(d);
  }
}

const TRUTHY = new Set(['true', '1', 'yes', 'on']);
const FALSY = new Set(['false', '0', 'no', 'off', '']);

class CoerceBooleanSchema extends Schema<boolean, unknown> {
  _parse(input: unknown, ctx: ParseContext): ParseResult<boolean> {
    if (typeof input === 'boolean') return valid(input);
    if (typeof input === 'string') {
      const lower = input.toLowerCase();
      if (TRUTHY.has(lower)) return valid(true);
      if (FALSY.has(lower)) return valid(false);
    }
    ctx.addIssue({ code: 'coerceBoolean', message: `Cannot coerce "${String(input)}" to boolean — expected one of: true/false/1/0/yes/no/on/off` });
    return INVALID;
  }
}

export const coerce = {
  number: () => new CoerceNumberSchema(),
  string: () => new CoerceStringSchema(),
  date: () => new CoerceDateSchema(),
  boolean: () => new CoerceBooleanSchema(),
};
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/__tests__/coerce/coerce.test.ts`
Expected: PASS (4 tests, including the differentiator case).

- [ ] **Step 5: Commit**

```bash
git add src/coerce/index.ts src/__tests__/coerce/coerce.test.ts
git commit -m "feat(coerce): coerce.number/string/date/boolean with intelligent boolean mapping"
```

---

### Task 14: Integration test — transform terminal + pipe + coerce end-to-end

**Files:**
- Test: `src/__tests__/integration/pipeline.test.ts`

**Interfaces:**
- Consumes: `string()` (Task 7), `coerce` (Task 13), `.transform()`/`.pipe()` (Task 6).

- [ ] **Step 1: Write the test (no new implementation — this is a pure integration/regression test)**

```ts
// src/__tests__/integration/pipeline.test.ts
import { describe, it, expect } from 'vitest';
import { string } from '../../schemas/string';
import { number } from '../../schemas/number';
import { coerce } from '../../coerce/index';

describe('pipeline integration — order of operations (spec §4.1)', () => {
  it('mutators run before checks, same type', () => {
    const s = string().trim().minLength(3);
    expect(s.safeParse('  ab  ').success).toBe(false); // trimmed to 'ab' (len 2) before minLength(3)
    expect(s.safeParse('  abc  ')).toEqual({ success: true, data: 'abc' });
  });

  it('transform is terminal; pipe re-validates the new type', () => {
    const s = string().trim().minLength(1).transform((v) => v.length).pipe(number().positive());
    expect(s.safeParse('  hello  ')).toEqual({ success: true, data: 5 });
    expect(s.safeParse('  ').success).toBe(false); // trimmed to '', fails minLength(1) — never reaches transform
  });

  it('coerce schemas accept unknown input and type-check after conversion', () => {
    const s = coerce.number().pipe(number().int().positive());
    expect(s.safeParse('42')).toEqual({ success: true, data: 42 });
    expect(s.safeParse('42.5').success).toBe(false); // coerces to 42.5, fails int()
  });
});
```

- [ ] **Step 2: Run test — should already pass given Phases 1–3 are complete**

Run: `npx vitest run src/__tests__/integration/pipeline.test.ts`
Expected: PASS (3 tests). If any fails, it reveals a real bug in Tasks 6/7/13 — fix the implementation there, not this test.

- [ ] **Step 3: Commit**

```bash
git add src/__tests__/integration/pipeline.test.ts
git commit -m "test: pipeline order-of-operations integration coverage"
```

---

> **Plan continues in a second document** — Phases 4–10 (composition/union, registry+validators port,
> type-level inference tests, `.when()`+criteriaMode, i18n, form/compat, packaging/bench) are specified
> with the same task structure in `docs/superpowers/plans/2026-10-16-v4-core-rewrite-part2.md`, to keep
> each plan file reviewable. Do not start Phase 4 until Phases 1–3 above are green and committed.
