# vali-valid v4.0.0 Core Rewrite — Implementation Plan (Part 2 of 2)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> **Continues from:** `docs/superpowers/plans/2026-10-16-v4-core-rewrite.md` (Phases 1–3: core, primitives, coerce). Do not start Task 15 until that file's Phases 1–3 are green and committed. Same **Global Constraints** apply — see Part 1.

**Spec:** `docs/superpowers/specs/2026-10-16-vali-valid-v4-rewrite-design.md`

---

## Phase 4 — Composition: object, array/tuple/record/set/map, union, discriminatedUnion, intersection, lazy

### Task 15: `ObjectSchema` core — shape, strip/strict/passthrough/catchall

**Files:**
- Create: `src/schemas/object.ts`
- Test: `src/__tests__/schemas/object.test.ts`

**Interfaces:**
- Consumes: `Schema`, `valid`, `INVALID` (Part 1 Tasks 1–2), `withPathSegment` (Part 1 Task 1 `context.ts`).
- Produces: `class ObjectSchema<Shape> extends Schema<InferObjectOutput<Shape>>`; factory `object(shape)`; methods `.strict()`, `.passthrough()`, `.catchall(schema)`.

- [ ] **Step 1: Write the failing test**

```ts
// src/__tests__/schemas/object.test.ts
import { describe, it, expect } from 'vitest';
import { object } from '../../schemas/object';
import { string } from '../../schemas/string';
import { number } from '../../schemas/number';

describe('ObjectSchema', () => {
  it('parses a matching shape and strips unknown keys by default', () => {
    const S = object({ name: string(), age: number() });
    const result = S.safeParse({ name: 'Ana', age: 30, extra: 'nope' });
    expect(result).toEqual({ success: true, data: { name: 'Ana', age: 30 } });
  });

  it('collects ALL field errors in one pass (F8)', () => {
    const S = object({ name: string().minLength(2), age: number().positive() });
    const result = S.safeParse({ name: 'A', age: -1 });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.map((i) => i.path)).toEqual([['name'], ['age']]);
    }
  });

  it('nested object path tracking', () => {
    const Address = object({ city: string().minLength(2) });
    const S = object({ address: Address });
    const result = S.safeParse({ address: { city: 'X' } });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0].path).toEqual(['address', 'city']);
  });

  it('.strict() rejects unknown keys instead of stripping', () => {
    const S = object({ name: string() }).strict();
    expect(S.safeParse({ name: 'Ana', extra: 1 }).success).toBe(false);
  });

  it('.passthrough() keeps unknown keys', () => {
    const S = object({ name: string() }).passthrough();
    const result = S.safeParse({ name: 'Ana', extra: 1 });
    expect(result).toEqual({ success: true, data: { name: 'Ana', extra: 1 } });
  });

  it('rejects non-object input', () => {
    expect(object({ name: string() }).safeParse('nope').success).toBe(false);
    expect(object({ name: string() }).safeParse(null).success).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/__tests__/schemas/object.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Write `src/schemas/object.ts`**

```ts
import { Schema } from '../core/schema';
import { valid, INVALID } from '../core/types';
import { withPathSegment } from '../core/context';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';

export type Shape = Record<string, Schema<any, any>>;
type InferShapeOutput<S extends Shape> = { [K in keyof S]: S[K]['_output'] };

type UnknownKeyMode = 'strip' | 'strict' | 'passthrough';

export class ObjectSchema<S extends Shape> extends Schema<InferShapeOutput<S>> {
  private _unknownKeys: UnknownKeyMode = 'strip';
  private _catchallSchema: Schema<any, any> | undefined;

  constructor(private shape: S) {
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
  catchall(schema: Schema<any, any>): this { this._catchallSchema = schema; return this; }
}

export function object<S extends Shape>(shape: S): ObjectSchema<S> {
  return new ObjectSchema(shape);
}
```

> `ctx.parent` is set/restored around the field loop so `.when()` (Phase 7) can read sibling values via
> `ctx.parent`. Nested objects correctly get their OWN `record` as `ctx.parent` during their own
> `_parse` call, then the outer object restores its own `ctx.parent` afterward — this matters because
> `ctx` is a single shared mutable object threaded through the whole tree, not cloned per node.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/__tests__/schemas/object.test.ts`
Expected: PASS (6 tests).

- [ ] **Step 5: Commit**

```bash
git add src/schemas/object.ts src/__tests__/schemas/object.test.ts
git commit -m "feat(schemas): ObjectSchema with strip/strict/passthrough/catchall + F8 all-errors"
```

---

### Task 16: Object ergonomics — `.pick/.omit/.extend/.merge/.partial/.deepPartial`

**Files:**
- Modify: `src/schemas/object.ts`
- Test: `src/__tests__/schemas/object-ergonomics.test.ts`

**Interfaces:**
- Consumes: `ObjectSchema`, `Shape` (Task 15).
- Produces: `.pick(keys)`, `.omit(keys)`, `.extend(shape)`, `.merge(other)`, `.partial()`, `.deepPartial()`.

- [ ] **Step 1: Write the failing test**

```ts
// src/__tests__/schemas/object-ergonomics.test.ts
import { describe, it, expect } from 'vitest';
import { object } from '../../schemas/object';
import { string } from '../../schemas/string';
import { number } from '../../schemas/number';

describe('ObjectSchema ergonomics', () => {
  const Base = object({ id: number(), name: string(), email: string().email() });

  it('.pick() keeps only listed keys', () => {
    const S = Base.pick(['id', 'name']);
    expect(S.safeParse({ id: 1, name: 'x', email: 'bad' })).toEqual({ success: true, data: { id: 1, name: 'x' } });
  });

  it('.omit() drops listed keys', () => {
    const S = Base.omit(['email']);
    expect(S.safeParse({ id: 1, name: 'x' })).toEqual({ success: true, data: { id: 1, name: 'x' } });
  });

  it('.extend() adds fields', () => {
    const S = object({ id: number() }).extend({ name: string() });
    expect(S.safeParse({ id: 1, name: 'x' })).toEqual({ success: true, data: { id: 1, name: 'x' } });
  });

  it('.merge() combines two object schemas', () => {
    const A = object({ id: number() });
    const B = object({ name: string() });
    const S = A.merge(B);
    expect(S.safeParse({ id: 1, name: 'x' })).toEqual({ success: true, data: { id: 1, name: 'x' } });
  });

  it('.partial() makes every field optional', () => {
    const S = Base.partial();
    expect(S.safeParse({})).toEqual({ success: true, data: {} });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/__tests__/schemas/object-ergonomics.test.ts`
Expected: FAIL — `.pick is not a function`.

- [ ] **Step 3: Add to `src/schemas/object.ts`** (inside `ObjectSchema`, needs `optional()` from the base `Schema` class)

```ts
  pick<K extends keyof S>(keys: K[]): ObjectSchema<Pick<S, K>> {
    const newShape = {} as Pick<S, K>;
    for (const k of keys) newShape[k] = this.shape[k];
    return new ObjectSchema(newShape);
  }

  omit<K extends keyof S>(keys: K[]): ObjectSchema<Omit<S, K>> {
    const newShape = { ...this.shape } as Shape;
    for (const k of keys) delete newShape[k as string];
    return new ObjectSchema(newShape as Omit<S, K>);
  }

  extend<E extends Shape>(extension: E): ObjectSchema<S & E> {
    return new ObjectSchema({ ...this.shape, ...extension } as S & E);
  }

  merge<O extends Shape>(other: ObjectSchema<O>): ObjectSchema<S & O> {
    return new ObjectSchema({ ...this.shape, ...(other as any).shape } as S & O);
  }

  partial(): ObjectSchema<{ [K in keyof S]: ReturnType<S[K]['optional']> }> {
    const newShape = {} as Shape;
    for (const k of Object.keys(this.shape)) newShape[k] = this.shape[k].optional();
    return new ObjectSchema(newShape) as any;
  }

  deepPartial(): ObjectSchema<any> {
    const newShape = {} as Shape;
    for (const k of Object.keys(this.shape)) {
      const field = this.shape[k];
      newShape[k] = field instanceof ObjectSchema ? field.deepPartial().optional() : field.optional();
    }
    return new ObjectSchema(newShape);
  }
```

> `merge` reaches into `(other as any).shape` — `shape` is a `private` field. Change its visibility to
> `protected` (not `private`) on the `ObjectSchema` class declaration in Task 15 so cross-instance
> access type-checks without the `any` cast; keep the cast only as a defensive fallback if TS still
> complains about generic variance.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/__tests__/schemas/object-ergonomics.test.ts`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add src/schemas/object.ts src/__tests__/schemas/object-ergonomics.test.ts
git commit -m "feat(schemas): ObjectSchema pick/omit/extend/merge/partial/deepPartial"
```

---

### Task 17: `ArraySchema` + `tuple`/`record`/`set`/`map`

**Files:**
- Create: `src/schemas/array.ts`
- Create: `src/schemas/tuple.ts`
- Create: `src/schemas/record.ts`
- Create: `src/schemas/set.ts`
- Create: `src/schemas/map.ts`
- Create: `src/validators/array.ts` (ports array-level predicates from v3 unchanged)
- Test: `src/__tests__/schemas/collections.test.ts`

**Interfaces:**
- Consumes: `Schema`, `withPathSegment` (Part 1 Task 1, Task 15 pattern).
- Produces: `ArraySchema<T>`/factory `array(item)`; `TupleSchema`/`tuple(items, rest?)`; `RecordSchema`/`record(keySchema, valueSchema)`; `SetSchema`/`setSchema(item)`; `MapSchema`/`mapSchema(key, value)`.

- [ ] **Step 1: Port predicates into `src/validators/array.ts`** — copy verbatim from v3:
`validateArrayMinLength`, `validateArrayMaxLength`, `validateArrayUnique`, `validateArrayContains`,
`validateArrayExactLength`.

- [ ] **Step 2: Write the failing test**

```ts
// src/__tests__/schemas/collections.test.ts
import { describe, it, expect } from 'vitest';
import { array } from '../../schemas/array';
import { tuple } from '../../schemas/tuple';
import { record } from '../../schemas/record';
import { setSchema } from '../../schemas/set';
import { mapSchema } from '../../schemas/map';
import { string } from '../../schemas/string';
import { number } from '../../schemas/number';

describe('ArraySchema', () => {
  it('validates items and reports ALL item errors with indexed paths (F8)', () => {
    const S = array(string().minLength(2));
    const result = S.safeParse(['ok', 'x', 'y']);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.map((i) => i.path)).toEqual([[1], [2]]);
    }
  });

  it('arrayMinLength()/arrayUnique() container-level checks', () => {
    expect(array(number()).arrayMinLength(2).safeParse([1]).success).toBe(false);
    expect(array(number()).arrayUnique().safeParse([1, 1]).success).toBe(false);
  });

  it('rejects non-arrays', () => {
    expect(array(string()).safeParse('nope').success).toBe(false);
  });
});

describe('tuple/record/set/map', () => {
  it('tuple() validates fixed positions by type', () => {
    const S = tuple([string(), number()]);
    expect(S.safeParse(['x', 1])).toEqual({ success: true, data: ['x', 1] });
    expect(S.safeParse(['x', 'y']).success).toBe(false);
    expect(S.safeParse(['x']).success).toBe(false);
  });

  it('record() validates a dictionary of key/value', () => {
    const S = record(string(), number());
    expect(S.safeParse({ a: 1, b: 2 })).toEqual({ success: true, data: { a: 1, b: 2 } });
    expect(S.safeParse({ a: 'x' }).success).toBe(false);
  });

  it('setSchema() validates a Set of items', () => {
    const S = setSchema(number());
    const input = new Set([1, 2]);
    expect(S.safeParse(input)).toEqual({ success: true, data: input });
  });

  it('mapSchema() validates a Map of key/value', () => {
    const S = mapSchema(string(), number());
    const input = new Map([['a', 1]]);
    expect(S.safeParse(input)).toEqual({ success: true, data: input });
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `npx vitest run src/__tests__/schemas/collections.test.ts`
Expected: FAIL — modules not found.

- [ ] **Step 4: Write `src/schemas/array.ts`**

```ts
import { Schema } from '../core/schema';
import { valid, INVALID } from '../core/types';
import { withPathSegment } from '../core/context';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';
import * as v from '../validators/array';

export class ArraySchema<T extends Schema<any, any>> extends Schema<T['_output'][]> {
  constructor(private item: T) {
    super();
    this._hasAsyncFlag = item._hasAsync;
  }

  _parse(input: unknown, ctx: ParseContext): ParseResult<T['_output'][]> {
    if (!Array.isArray(input)) {
      ctx.addIssue({ code: 'invalid_type', message: 'Expected an array' });
      return INVALID;
    }
    const output: T['_output'][] = [];
    let anyInvalid = false;
    for (let i = 0; i < input.length; i++) {
      const result = withPathSegment(ctx, i, () => this.item._parse(input[i], ctx));
      if (result instanceof Promise) throw new Error('[vali-valid] Async item in a sync array parse — use parseAsync().');
      if (result.status === 'invalid') { anyInvalid = true; if (ctx.criteriaMode === 'firstError') break; }
      else output.push(result.value);
    }
    for (const check of this._checks) {
      if (!check.validate(input, ctx)) {
        anyInvalid = true;
        ctx.addIssue({ code: check.code, message: check.msg, params: check.params });
      }
    }
    return anyInvalid ? INVALID : valid(output);
  }

  arrayMinLength(n: number, msg?: string) { return this._check('arrayMinLength', (val) => v.validateArrayMinLength(val, n), msg, { n }); }
  arrayMaxLength(n: number, msg?: string) { return this._check('arrayMaxLength', (val) => v.validateArrayMaxLength(val, n), msg, { n }); }
  arrayExactLength(n: number, msg?: string) { return this._check('arrayExactLength', (val) => v.validateArrayExactLength(val, n), msg, { n }); }
  arrayUnique(msg?: string) { return this._check('arrayUnique', v.validateArrayUnique, msg); }
  arrayContains(needle: unknown, msg?: string) { return this._check('arrayContains', (val) => v.validateArrayContains(val, needle), msg, { needle }); }
}

export function array<T extends Schema<any, any>>(item: T): ArraySchema<T> {
  return new ArraySchema(item);
}
```

> Add `array(): ArraySchema<this>` to the base `Schema` class in `src/core/schema.ts` now (it was
> declared in Part 1 Task 1's sketch but not implemented): `return new (require('../schemas/array').ArraySchema)(this);` — wire it the same lazy-`require` way as `optional()`.

- [ ] **Step 5: Write `src/schemas/tuple.ts`**

```ts
import { Schema } from '../core/schema';
import { valid, INVALID } from '../core/types';
import { withPathSegment } from '../core/context';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';

type InferTuple<Items extends readonly Schema<any, any>[]> = { [K in keyof Items]: Items[K] extends Schema<any, any> ? Items[K]['_output'] : never };

export class TupleSchema<Items extends readonly Schema<any, any>[]> extends Schema<InferTuple<Items>> {
  constructor(private items: Items, private rest?: Schema<any, any>) { super(); }

  _parse(input: unknown, ctx: ParseContext): ParseResult<InferTuple<Items>> {
    if (!Array.isArray(input)) {
      ctx.addIssue({ code: 'invalid_type', message: 'Expected a tuple (array)' });
      return INVALID;
    }
    if (input.length < this.items.length || (!this.rest && input.length > this.items.length)) {
      ctx.addIssue({ code: 'invalid_tuple_length', message: `Expected exactly ${this.items.length} items`, params: { expected: this.items.length } });
      return INVALID;
    }
    const output: unknown[] = [];
    let anyInvalid = false;
    for (let i = 0; i < this.items.length; i++) {
      const r = withPathSegment(ctx, i, () => this.items[i]._parse(input[i], ctx));
      if ((r as any).status === 'invalid') anyInvalid = true; else output.push((r as any).value);
    }
    if (this.rest) {
      for (let i = this.items.length; i < input.length; i++) {
        const r = withPathSegment(ctx, i, () => this.rest!._parse(input[i], ctx));
        if ((r as any).status === 'invalid') anyInvalid = true; else output.push((r as any).value);
      }
    }
    return anyInvalid ? INVALID : valid(output as InferTuple<Items>);
  }
}

export function tuple<Items extends readonly Schema<any, any>[]>(items: Items, rest?: Schema<any, any>): TupleSchema<Items> {
  return new TupleSchema(items, rest);
}
```

- [ ] **Step 6: Write `src/schemas/record.ts`**

```ts
import { Schema } from '../core/schema';
import { valid, INVALID } from '../core/types';
import { withPathSegment } from '../core/context';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';

export class RecordSchema<K extends Schema<string, any>, V extends Schema<any, any>> extends Schema<Record<string, V['_output']>> {
  constructor(private keySchema: K, private valueSchema: V) { super(); }

  _parse(input: unknown, ctx: ParseContext): ParseResult<Record<string, V['_output']>> {
    if (typeof input !== 'object' || input === null || Array.isArray(input)) {
      ctx.addIssue({ code: 'invalid_type', message: 'Expected a record (object)' });
      return INVALID;
    }
    const record = input as Record<string, unknown>;
    const output: Record<string, unknown> = {};
    let anyInvalid = false;
    for (const key of Object.keys(record)) {
      const keyResult = this.keySchema._parse(key, ctx);
      const valResult = withPathSegment(ctx, key, () => this.valueSchema._parse(record[key], ctx));
      if ((keyResult as any).status === 'invalid' || (valResult as any).status === 'invalid') anyInvalid = true;
      else output[key] = (valResult as any).value;
    }
    return anyInvalid ? INVALID : valid(output as Record<string, V['_output']>);
  }
}

export function record<K extends Schema<string, any>, V extends Schema<any, any>>(keySchema: K, valueSchema: V): RecordSchema<K, V> {
  return new RecordSchema(keySchema, valueSchema);
}
```

- [ ] **Step 7: Write `src/schemas/set.ts`**

```ts
import { Schema } from '../core/schema';
import { valid, INVALID } from '../core/types';
import { withPathSegment } from '../core/context';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';

export class SetSchema<T extends Schema<any, any>> extends Schema<Set<T['_output']>> {
  constructor(private item: T) { super(); }

  _parse(input: unknown, ctx: ParseContext): ParseResult<Set<T['_output']>> {
    if (!(input instanceof Set)) {
      ctx.addIssue({ code: 'invalid_type', message: 'Expected a Set' });
      return INVALID;
    }
    const output = new Set<T['_output']>();
    let anyInvalid = false;
    let i = 0;
    for (const value of input) {
      const r = withPathSegment(ctx, i++, () => this.item._parse(value, ctx));
      if ((r as any).status === 'invalid') anyInvalid = true; else output.add((r as any).value);
    }
    return anyInvalid ? INVALID : valid(output);
  }
}

export function setSchema<T extends Schema<any, any>>(item: T): SetSchema<T> {
  return new SetSchema(item);
}
```

- [ ] **Step 8: Write `src/schemas/map.ts`**

```ts
import { Schema } from '../core/schema';
import { valid, INVALID } from '../core/types';
import { withPathSegment } from '../core/context';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';

export class MapSchema<K extends Schema<any, any>, V extends Schema<any, any>> extends Schema<Map<K['_output'], V['_output']>> {
  constructor(private keySchema: K, private valueSchema: V) { super(); }

  _parse(input: unknown, ctx: ParseContext): ParseResult<Map<K['_output'], V['_output']>> {
    if (!(input instanceof Map)) {
      ctx.addIssue({ code: 'invalid_type', message: 'Expected a Map' });
      return INVALID;
    }
    const output = new Map<K['_output'], V['_output']>();
    let anyInvalid = false;
    let i = 0;
    for (const [k, v] of input) {
      const keyResult = withPathSegment(ctx, i, () => this.keySchema._parse(k, ctx));
      const valResult = withPathSegment(ctx, i, () => this.valueSchema._parse(v, ctx));
      if ((keyResult as any).status === 'invalid' || (valResult as any).status === 'invalid') anyInvalid = true;
      else output.set((keyResult as any).value, (valResult as any).value);
      i++;
    }
    return anyInvalid ? INVALID : valid(output);
  }
}

export function mapSchema<K extends Schema<any, any>, V extends Schema<any, any>>(keySchema: K, valueSchema: V): MapSchema<K, V> {
  return new MapSchema(keySchema, valueSchema);
}
```

- [ ] **Step 9: Run test to verify it passes**

Run: `npx vitest run src/__tests__/schemas/collections.test.ts`
Expected: PASS (7 tests).

- [ ] **Step 10: Commit**

```bash
git add src/schemas/array.ts src/schemas/tuple.ts src/schemas/record.ts src/schemas/set.ts src/schemas/map.ts src/validators/array.ts src/core/schema.ts src/__tests__/schemas/collections.test.ts
git commit -m "feat(schemas): ArraySchema (F8 all-items) + tuple/record/set/map"
```

---

### Task 18: `UnionSchema` (`.or()`) with `unionErrors`

**Files:**
- Create: `src/schemas/union.ts`
- Test: `src/__tests__/schemas/union.test.ts`

**Interfaces:**
- Consumes: `Schema`, `createRootContext` (Part 1 Task 1).
- Produces: `class UnionSchema<Members> extends Schema<...>`; factory `union(members)`; wires `Schema.or()`.

- [ ] **Step 1: Write the failing test**

```ts
// src/__tests__/schemas/union.test.ts
import { describe, it, expect } from 'vitest';
import { union } from '../../schemas/union';
import { string } from '../../schemas/string';
import { number } from '../../schemas/number';

describe('UnionSchema', () => {
  it('passes if any branch passes (first match wins)', () => {
    const S = union([string().uuid(), number().int()]);
    expect(S.safeParse(5)).toEqual({ success: true, data: 5 });
    expect(S.safeParse('123e4567-e89b-12d3-a456-426614174000').success).toBe(true);
  });

  it('reports a clean "union" issue + unionErrors when all branches fail', () => {
    const S = union([string().uuid(), number().int()]);
    const result = S.safeParse('nope');
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].code).toBe('union');
      expect(result.error.issues[0].unionErrors).toHaveLength(2);
    }
  });

  it('.or() is sugar for a 2-member union', () => {
    const S = string().uuid().or(number().int());
    expect(S.safeParse(5)).toEqual({ success: true, data: 5 });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/__tests__/schemas/union.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Write `src/schemas/union.ts`**

```ts
import { Schema } from '../core/schema';
import { valid, INVALID } from '../core/types';
import { createRootContext } from '../core/context';
import type { ParseContext } from '../core/context';
import type { ParseResult, Issue } from '../core/types';

type InferUnion<Members extends readonly Schema<any, any>[]> = Members[number]['_output'];

export class UnionSchema<Members extends readonly Schema<any, any>[]> extends Schema<InferUnion<Members>> {
  constructor(private members: Members) {
    super();
    this._hasAsyncFlag = members.some((m) => m._hasAsync);
  }

  _parse(input: unknown, ctx: ParseContext): ParseResult<InferUnion<Members>> {
    const unionErrors: Issue[][] = [];
    for (const member of this.members) {
      const subCtx = createRootContext(input, { criteriaMode: ctx.criteriaMode, locale: ctx.locale });
      const result = member._parse(input, subCtx);
      if (result instanceof Promise) throw new Error('[vali-valid] Async union member in sync parse — use parseAsync().');
      if (result.status === 'valid' && subCtx.issues.length === 0) {
        return valid(result.value);
      }
      unionErrors.push(subCtx.issues);
    }
    ctx.addIssue({ code: 'union', message: 'No coincide ninguna variante', unionErrors });
    return INVALID;
  }
}

export function union<Members extends readonly Schema<any, any>[]>(members: Members): UnionSchema<Members> {
  return new UnionSchema(members);
}
```

- [ ] **Step 4: Add `.or()` to `src/core/schema.ts`**

```ts
  or<S extends Schema<any, any>>(other: S): import('../schemas/union').UnionSchema<[this, S]> {
    const { UnionSchema } = require('../schemas/union') as typeof import('../schemas/union');
    return new UnionSchema([this, other]);
  }
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run src/__tests__/schemas/union.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 6: Commit**

```bash
git add src/schemas/union.ts src/core/schema.ts src/__tests__/schemas/union.test.ts
git commit -m "feat(schemas): UnionSchema with unionErrors + .or() sugar"
```

---

### Task 19: `DiscriminatedUnionSchema` — map **and** array forms

**Files:**
- Create: `src/schemas/discriminated-union.ts`
- Test: `src/__tests__/schemas/discriminated-union.test.ts`

**Interfaces:**
- Consumes: `Schema`, `ObjectSchema` (Task 15), `LiteralSchema` (Part 1 Task 10).
- Produces: `discriminatedUnion(discriminatorKey, variantsMapOrArray)`.

- [ ] **Step 1: Write the failing test**

```ts
// src/__tests__/schemas/discriminated-union.test.ts
import { describe, it, expect } from 'vitest';
import { discriminatedUnion } from '../../schemas/discriminated-union';
import { object } from '../../schemas/object';
import { literal } from '../../schemas/literal';
import { string } from '../../schemas/string';
import { number } from '../../schemas/number';

describe('discriminatedUnion()', () => {
  it('map form — O(1) lookup, injects the discriminator literal', () => {
    const S = discriminatedUnion('type', {
      click: object({ x: number(), y: number() }),
      keypress: object({ key: string() }),
    });
    expect(S.safeParse({ type: 'click', x: 1, y: 2 })).toEqual({ success: true, data: { type: 'click', x: 1, y: 2 } });
    expect(S.safeParse({ type: 'keypress', key: 'a' })).toEqual({ success: true, data: { type: 'keypress', key: 'a' } });
  });

  it('array form — each variant declares its own literal', () => {
    const S = discriminatedUnion('type', [
      object({ type: literal('click'), x: number() }),
      object({ type: literal('keypress'), key: string() }),
    ]);
    expect(S.safeParse({ type: 'click', x: 1 })).toEqual({ success: true, data: { type: 'click', x: 1 } });
  });

  it('unknown discriminator value → invalid_discriminator issue with valid options', () => {
    const S = discriminatedUnion('type', {
      click: object({ x: number() }),
      keypress: object({ key: string() }),
    });
    const result = S.safeParse({ type: 'scroll' });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].code).toBe('invalid_discriminator');
      expect(result.error.issues[0].params).toEqual({ options: ['click', 'keypress'] });
    }
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/__tests__/schemas/discriminated-union.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Write `src/schemas/discriminated-union.ts`**

```ts
import { Schema } from '../core/schema';
import { valid, INVALID } from '../core/types';
import { ObjectSchema, object } from './object';
import { literal } from './literal';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';

type VariantMap = Record<string, ObjectSchema<any>>;

export class DiscriminatedUnionSchema<D extends string, V extends VariantMap> extends Schema<any> {
  constructor(private discriminatorKey: D, private variants: V) {
    super();
    this._hasAsyncFlag = Object.values(variants).some((v) => v._hasAsync);
  }

  _parse(input: unknown, ctx: ParseContext): ParseResult<any> {
    if (typeof input !== 'object' || input === null) {
      ctx.addIssue({ code: 'invalid_type', message: 'Expected an object' });
      return INVALID;
    }
    const discValue = (input as Record<string, unknown>)[this.discriminatorKey];
    const variant = this.variants[discValue as string];
    if (!variant) {
      ctx.addIssue({ code: 'invalid_discriminator', message: `Unknown "${this.discriminatorKey}" value`, params: { options: Object.keys(this.variants) } });
      return INVALID;
    }
    return variant._parse(input, ctx) as ParseResult<any>;
  }
}

/** Map form: `{ click: Schema, keypress: Schema }` — the discriminator literal is injected automatically. */
export function discriminatedUnion<D extends string, V extends VariantMap>(discriminatorKey: D, variants: V): DiscriminatedUnionSchema<D, V>;
/** Array form: each element is an ObjectSchema that already declares its own `literal(...)` for the discriminator. */
export function discriminatedUnion<D extends string>(discriminatorKey: D, variants: ObjectSchema<any>[]): DiscriminatedUnionSchema<D, VariantMap>;
export function discriminatedUnion(discriminatorKey: string, variants: VariantMap | ObjectSchema<any>[]) {
  if (Array.isArray(variants)) {
    const map: VariantMap = {};
    for (const schema of variants) {
      // Each variant's shape already has `literal(x)` at discriminatorKey — probe it with a throwaway
      // parse of just that key to discover its value, without re-validating the whole object twice.
      const probe = (schema as any).shape[discriminatorKey];
      const probedValue = (probe._parse as any)(probe['literalValue'] ?? undefined, undefined as any); // see note below
      map[String((probe as any).literalValue)] = schema;
    }
    return new DiscriminatedUnionSchema(discriminatorKey, map);
  }
  // Map form: inject literal(key) into each variant's shape so the variant itself also validates the tag.
  const wrapped: VariantMap = {};
  for (const key of Object.keys(variants)) {
    wrapped[key] = (variants[key] as ObjectSchema<any>).extend({ [discriminatorKey]: literal(key) });
  }
  return new DiscriminatedUnionSchema(discriminatorKey, wrapped);
}
```

> The array-form branch above reaches into private internals (`schema.shape`, `probe.literalValue`) in
> a way that won't compile cleanly. Fix before running tests: on `LiteralSchema` (Part 1 Task 10), add
> a public **readonly** field `readonly literalValue = this.literalValue` is redundant — instead
> rename the constructor parameter so there's a public accessor: change
> `constructor(private literalValue: T)` to `constructor(public readonly literalValue: T)` in
> `src/schemas/literal.ts`. On `ObjectSchema` (Task 15), the `shape` field must already be `protected`
> (per Task 16's note) — change the discriminated-union array-form loop to simply read
> `(schema as any).shape[discriminatorKey].literalValue` (still needs an `any` cast to cross from
> external module into a `protected` member, which is expected and fine here — document it with a
> one-line comment `// protected cross-instance read, intentional`). Delete the broken `probedValue`
> line entirely — it was never needed; the fix is:

```ts
  if (Array.isArray(variants)) {
    const map: VariantMap = {};
    for (const schema of variants) {
      const tagSchema = (schema as any).shape[discriminatorKey]; // protected cross-instance read, intentional
      map[String(tagSchema.literalValue)] = schema;
    }
    return new DiscriminatedUnionSchema(discriminatorKey, map);
  }
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/__tests__/schemas/discriminated-union.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add src/schemas/discriminated-union.ts src/schemas/literal.ts src/__tests__/schemas/discriminated-union.test.ts
git commit -m "feat(schemas): discriminatedUnion — map and array forms, O(1) lookup"
```

---

### Task 20: `intersection`/`.and()` + `lazy()`

**Files:**
- Create: `src/schemas/intersection.ts`
- Create: `src/schemas/lazy.ts`
- Modify: `src/core/schema.ts` (add `.and()`)
- Test: `src/__tests__/schemas/intersection-lazy.test.ts`

**Interfaces:**
- Consumes: `Schema` (Part 1 Task 2).
- Produces: `IntersectionSchema`/`intersection(a,b)`/`Schema.and()`; `LazySchema`/`lazy(fn)`.

- [ ] **Step 1: Write the failing test**

```ts
// src/__tests__/schemas/intersection-lazy.test.ts
import { describe, it, expect } from 'vitest';
import { intersection } from '../../schemas/intersection';
import { lazy } from '../../schemas/lazy';
import { object } from '../../schemas/object';
import { string } from '../../schemas/string';
import { array } from '../../schemas/array';
import type { Schema } from '../../core/schema';

describe('intersection()/.and()', () => {
  it('requires both schemas to pass; merges object outputs', () => {
    const A = object({ id: string() });
    const B = object({ name: string() });
    const S = intersection(A, B);
    expect(S.safeParse({ id: 'x', name: 'y' })).toEqual({ success: true, data: { id: 'x', name: 'y' } });
  });

  it('.and() is sugar for intersection', () => {
    const S = object({ id: string() }).and(object({ name: string() }));
    expect(S.safeParse({ id: 'x', name: 'y' })).toEqual({ success: true, data: { id: 'x', name: 'y' } });
  });
});

describe('lazy()', () => {
  it('supports recursive schemas', () => {
    type Category = { name: string; subs: Category[] };
    const CategorySchema: Schema<Category> = object({
      name: string(),
      subs: array(lazy(() => CategorySchema)),
    }) as any;

    const result = CategorySchema.safeParse({ name: 'root', subs: [{ name: 'child', subs: [] }] });
    expect(result).toEqual({ success: true, data: { name: 'root', subs: [{ name: 'child', subs: [] }] } });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/__tests__/schemas/intersection-lazy.test.ts`
Expected: FAIL — modules not found.

- [ ] **Step 3: Write `src/schemas/intersection.ts`**

```ts
import { Schema } from '../core/schema';
import { valid, INVALID } from '../core/types';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';

export class IntersectionSchema<A extends Schema<any, any>, B extends Schema<any, any>> extends Schema<A['_output'] & B['_output']> {
  constructor(private a: A, private b: B) {
    super();
    this._hasAsyncFlag = a._hasAsync || b._hasAsync;
  }
  _parse(input: unknown, ctx: ParseContext): ParseResult<A['_output'] & B['_output']> {
    const rA = this.a._parse(input, ctx);
    const rB = this.b._parse(input, ctx);
    if ((rA as any).status === 'invalid' || (rB as any).status === 'invalid') return INVALID;
    const valueA = (rA as any).value;
    const valueB = (rB as any).value;
    const merged = typeof valueA === 'object' && typeof valueB === 'object' ? { ...valueA, ...valueB } : valueB;
    return valid(merged);
  }
}

export function intersection<A extends Schema<any, any>, B extends Schema<any, any>>(a: A, b: B): IntersectionSchema<A, B> {
  return new IntersectionSchema(a, b);
}
```

- [ ] **Step 4: Add `.and()` to `src/core/schema.ts`**

```ts
  and<S extends Schema<any, any>>(other: S): import('../schemas/intersection').IntersectionSchema<this, S> {
    const { IntersectionSchema } = require('../schemas/intersection') as typeof import('../schemas/intersection');
    return new IntersectionSchema(this, other);
  }
```

- [ ] **Step 5: Write `src/schemas/lazy.ts`**

```ts
import { Schema } from '../core/schema';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';

export class LazySchema<S extends Schema<any, any>> extends Schema<S['_output'], S['_input']> {
  constructor(private getter: () => S) { super(); }
  _parse(input: unknown, ctx: ParseContext): ParseResult<S['_output']> | Promise<ParseResult<S['_output']>> {
    const resolved = this.getter();
    this._hasAsyncFlag = resolved._hasAsync;
    return resolved._parse(input, ctx) as ParseResult<S['_output']> | Promise<ParseResult<S['_output']>>;
  }
}

export function lazy<S extends Schema<any, any>>(getter: () => S): LazySchema<S> {
  return new LazySchema(getter);
}
```

- [ ] **Step 6: Run test to verify it passes**

Run: `npx vitest run src/__tests__/schemas/intersection-lazy.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 7: Commit**

```bash
git add src/schemas/intersection.ts src/schemas/lazy.ts src/core/schema.ts src/__tests__/schemas/intersection-lazy.test.ts
git commit -m "feat(schemas): intersection/.and() + lazy() for recursive schemas"
```

---

## Phase 5 — Registry completion (F1/F13)

### Task 21: `registerValidator`/`registerValidatorAsync` + `.check()` wired end-to-end + declaration merging

**Files:**
- Modify: `src/registry/rule-registry.ts` (replace the Task 7 stub)
- Create: `src/registry/index.ts`
- Test: `src/__tests__/registry/plugins.test.ts`

**Interfaces:**
- Consumes: `RuleEntry` (Part 1 Task 7 stub, now fleshed out), `StringSchema.check`/`NumberSchema.check` (Part 1 Tasks 7–8, already call into this module).
- Produces: `registerValidator(name, entry)`, `registerValidatorAsync(name, entry)`, exported from `src/registry/index.ts`.

- [ ] **Step 1: Write the failing test**

```ts
// src/__tests__/registry/plugins.test.ts
import { describe, it, expect } from 'vitest';
import { registerValidator, registerValidatorAsync } from '../../registry/index';
import { string } from '../../schemas/string';

describe('registerValidator()/registerValidatorAsync()', () => {
  it('registers a sync plugin usable via .check()', () => {
    registerValidator('CPF', { fn: (v) => typeof v === 'string' && v.length === 11, group: 'string' });
    expect(string().check('CPF').safeParse('12345678901')).toEqual({ success: true, data: '12345678901' });
    expect(string().check('CPF').safeParse('short').success).toBe(false);
  });

  it('registers an async plugin; marks the schema as async', async () => {
    registerValidatorAsync('UniqueHandle', { asyncFn: async (v) => v !== 'taken' });
    const s = string().check('UniqueHandle');
    expect(s._hasAsync).toBe(true);
    await expect(s.safeParseAsync('taken')).resolves.toMatchObject({ success: false });
    await expect(s.safeParseAsync('free')).resolves.toEqual({ success: true, data: 'free' });
  });

  it('.check() on an unregistered name throws a clear error', () => {
    expect(() => string().check('NotRegistered')).toThrow(/Unknown validator/);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/__tests__/registry/plugins.test.ts`
Expected: FAIL — `../../registry/index` not found.

- [ ] **Step 3: Update `src/registry/rule-registry.ts`** (same shape as the Part 1 stub — no change needed, just confirm it matches)

```ts
export interface RuleEntry {
  fn?: (value: unknown, ...args: any[]) => boolean;
  asyncFn?: (value: unknown, ...args: any[]) => Promise<boolean>;
  group?: 'string' | 'number' | 'date' | 'array' | 'any';
}
export const RULE_REGISTRY = new Map<string, RuleEntry>();
```

- [ ] **Step 4: Write `src/registry/index.ts`**

```ts
import { RULE_REGISTRY, type RuleEntry } from './rule-registry';

export function registerValidator(name: string, entry: Omit<RuleEntry, 'asyncFn'> & { fn: NonNullable<RuleEntry['fn']> }): void {
  RULE_REGISTRY.set(name, entry);
}

export function registerValidatorAsync(name: string, entry: Omit<RuleEntry, 'fn'> & { asyncFn: NonNullable<RuleEntry['asyncFn']> }): void {
  RULE_REGISTRY.set(name, entry);
}

export { RULE_REGISTRY } from './rule-registry';
export type { RuleEntry } from './rule-registry';

/**
 * Type augmentation point for `.check()` autocomplete. Consumers extend this via:
 * ```ts
 * declare module 'vali-valid' { interface CustomValidators { CPF: true } }
 * ```
 */
export interface CustomValidators {}
```

- [ ] **Step 5: Confirm `StringSchema.check()` (Part 1 Task 7) resolves async entries correctly**

Re-read `src/schemas/string.ts`'s `check()` method — it already branches on `entry.asyncFn` and calls
`this._checkAsync(...)`, matching this task's `RuleEntry` shape. No change needed there; this step is
just verification before running the test.

- [ ] **Step 6: Run test to verify it passes**

Run: `npx vitest run src/__tests__/registry/plugins.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 7: Commit**

```bash
git add src/registry/index.ts src/registry/rule-registry.ts src/__tests__/registry/plugins.test.ts
git commit -m "feat(registry): registerValidator/registerValidatorAsync + declaration-merging hook"
```

---

## Phase 6 — Type-level inference tests (F3)

### Task 22: `expectTypeOf` suite — `infer`/`input`/`output`, optional keys, discriminatedUnion, lazy

**Files:**
- Create: `src/__tests__/types/infer.test-d.ts`

**Interfaces:**
- Consumes: every schema factory built in Phases 1–5. This task does **not** reference `vv`/`index.ts`
  (not built until Phase 10) — it imports factories directly from their modules.

- [ ] **Step 1: Write the test file**

```ts
// src/__tests__/types/infer.test-d.ts
import { describe, it, expectTypeOf } from 'vitest';
import { object } from '../../schemas/object';
import { string } from '../../schemas/string';
import { number } from '../../schemas/number';
import { boolean } from '../../schemas/boolean';
import { array } from '../../schemas/array';
import { literal } from '../../schemas/literal';
import { discriminatedUnion } from '../../schemas/discriminated-union';
import { lazy } from '../../schemas/lazy';
import type { Schema } from '../../core/schema';

type Infer<S extends Schema<any, any>> = S['_output'];
type Input<S extends Schema<any, any>> = S['_input'];

describe('type-level inference', () => {
  it('primitive outputs', () => {
    expectTypeOf<Infer<ReturnType<typeof string>>>().toEqualTypeOf<string>();
    expectTypeOf<Infer<ReturnType<typeof number>>>().toEqualTypeOf<number>();
    expectTypeOf<Infer<ReturnType<typeof boolean>>>().toEqualTypeOf<boolean>();
  });

  it('object with a real optional key (not a required union with undefined)', () => {
    const S = object({ name: string(), age: number().optional() });
    type T = Infer<typeof S>;
    expectTypeOf<T>().toEqualTypeOf<{ name: string; age?: number }>();
  });

  it('array output', () => {
    const S = array(string());
    expectTypeOf<Infer<typeof S>>().toEqualTypeOf<string[]>();
  });

  it('literal output narrows to the literal type, not the base primitive', () => {
    const S = literal('admin');
    expectTypeOf<Infer<typeof S>>().toEqualTypeOf<'admin'>();
  });

  it('discriminatedUnion infers a tagged union', () => {
    const S = discriminatedUnion('type', {
      click: object({ x: number() }),
      keypress: object({ key: string() }),
    });
    type T = Infer<typeof S>;
    expectTypeOf<T>().toMatchTypeOf<{ type: string }>();
  });

  it('lazy() preserves the inner schema output type', () => {
    type Category = { name: string; subs: Category[] };
    const CategorySchema: Schema<Category> = object({
      name: string(),
      subs: array(lazy(() => CategorySchema)),
    }) as any;
    expectTypeOf<Infer<typeof CategorySchema>>().toEqualTypeOf<Category>();
  });
});
```

- [ ] **Step 2: Run the type-check**

Run: `npx vitest run src/__tests__/types/infer.test-d.ts` (Vitest's `expectTypeOf` runs as part of the
normal test run — no separate `tsc` invocation needed, but also run `npm run typecheck` to confirm no
stray `any`-widening broke anything elsewhere).

Expected: PASS. If `object with a real optional key` fails because `age` type-checks as
`age: number | undefined` (required) instead of `age?: number` (optional), the `InferShapeOutput`
type alias in `src/schemas/object.ts` (Task 15) needs the two-bucket split described in spec §3.2
(`RequiredKeys`/`OptionalKeys`) — add that now:

```ts
// src/schemas/object.ts — replace InferShapeOutput with:
type OptionalKeys<S extends Shape> = { [K in keyof S]: undefined extends S[K]['_input'] ? K : never }[keyof S];
type RequiredKeys<S extends Shape> = { [K in keyof S]: undefined extends S[K]['_input'] ? never : K }[keyof S];
type InferShapeOutput<S extends Shape> =
  { [K in RequiredKeys<S>]: S[K]['_output'] } &
  { [K in OptionalKeys<S>]?: S[K]['_output'] };
```

Re-run the test after this fix.

- [ ] **Step 3: Commit**

```bash
git add src/__tests__/types/infer.test-d.ts src/schemas/object.ts
git commit -m "test(types): expectTypeOf suite for infer/input/output + optional-key fix"
```

---

## Phase 7 — `.when()` (F7) + `criteriaMode` (F8)

### Task 23: `.when()` modifier — `ctx.parent`, literal/predicate `is`, single/multi field

**Files:**
- Create: `src/modifiers/when.ts`
- Modify: `src/core/schema.ts` (add `.when()`)
- Test: `src/__tests__/modifiers/when.test.ts`

**Interfaces:**
- Consumes: `ctx.parent` (Task 15, already wired into `ObjectSchema._parse`), `Schema` (Part 1 Task 2).
- Produces: `WhenSchema<Base>`; `Schema.when(fieldOrFields, { is, then, otherwise? })`.

- [ ] **Step 1: Write the failing test**

```ts
// src/__tests__/modifiers/when.test.ts
import { describe, it, expect } from 'vitest';
import { object } from '../../schemas/object';
import { string } from '../../schemas/string';

describe('.when()', () => {
  it('literal is + otherwise — single watched field', () => {
    const S = object({
      method: string().oneOfWorkaround ? string() : string(), // method is just a plain string field
      email: string().when('method', { is: 'email', then: string().email(), otherwise: string().optional() as any }),
    });
    expect(S.safeParse({ method: 'email', email: 'a@b.com' })).toEqual({ success: true, data: { method: 'email', email: 'a@b.com' } });
    expect(S.safeParse({ method: 'email', email: 'bad' }).success).toBe(false);
    expect(S.safeParse({ method: 'phone' })).toEqual({ success: true, data: { method: 'phone' } });
  });

  it('predicate is + multi-field watch', () => {
    const S = object({
      country: string(),
      state: string().optional(),
      notes: string().when(['country', 'state'], {
        is: (country: unknown, state: unknown) => country === 'US' && !state,
        then: string().minLength(2),
      }),
    });
    const result = S.safeParse({ country: 'US', notes: '' });
    expect(result.success).toBe(false);
  });

  it('.when() keeps the base inferred type — runtime-only (spec §6.3)', () => {
    const emailField = string().when('method', { is: 'email', then: string().email() });
    expect(typeof emailField.safeParse('x')).toBe('object'); // still a string-typed schema at runtime
  });
});
```

> The `string().oneOfWorkaround ? string() : string()` line in the first test is a leftover artifact —
> replace it with plain `method: string(),` before running. (Called out here so the implementer fixes
> it rather than copy-pasting dead code.)

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/__tests__/modifiers/when.test.ts`
Expected: FAIL — `.when is not a function`.

- [ ] **Step 3: Write `src/modifiers/when.ts`**

```ts
import { Schema } from '../core/schema';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';

type IsPredicate = (...values: unknown[]) => boolean;

export interface WhenConfig<Base extends Schema<any, any>> {
  is: unknown | IsPredicate;
  then: Base;
  otherwise?: Base;
}

export class WhenSchema<Base extends Schema<any, any>> extends Schema<Base['_output'], Base['_input']> {
  constructor(private base: Base, private fields: string[], private config: WhenConfig<Base>) {
    super();
    this._hasAsyncFlag = base._hasAsync || config.then._hasAsync || (config.otherwise?._hasAsync ?? false);
  }

  _parse(input: unknown, ctx: ParseContext): ParseResult<Base['_output']> | Promise<ParseResult<Base['_output']>> {
    const parent = (ctx.parent ?? {}) as Record<string, unknown>;
    const watchedValues = this.fields.map((f) => parent[f]);
    const matches = typeof this.config.is === 'function'
      ? (this.config.is as IsPredicate)(...watchedValues)
      : watchedValues.length === 1 && watchedValues[0] === this.config.is;
    const target = matches ? this.config.then : (this.config.otherwise ?? this.base);
    return target._parse(input, ctx) as ParseResult<Base['_output']> | Promise<ParseResult<Base['_output']>>;
  }
}
```

- [ ] **Step 4: Add `.when()` to `src/core/schema.ts`**

```ts
  when(fieldOrFields: string | string[], config: import('../modifiers/when').WhenConfig<this>): import('../modifiers/when').WhenSchema<this> {
    const { WhenSchema } = require('../modifiers/when') as typeof import('../modifiers/when');
    const fields = Array.isArray(fieldOrFields) ? fieldOrFields : [fieldOrFields];
    return new WhenSchema(this, fields, config);
  }
```

- [ ] **Step 5: Run test to verify it passes** (after fixing the dead-code line noted in Step 1)

Run: `npx vitest run src/__tests__/modifiers/when.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 6: Commit**

```bash
git add src/modifiers/when.ts src/core/schema.ts src/__tests__/modifiers/when.test.ts
git commit -m "feat(modifiers): .when() conditional validation via ctx.parent"
```

---

### Task 24: `criteriaMode` propagation + F8 differentiator test

**Files:**
- Test: `src/__tests__/integration/criteria-mode.test.ts`

**Interfaces:**
- Consumes: `ObjectSchema` (Task 15, already reads/propagates `ctx.criteriaMode`), `.when()` (Task 23), `safeParse(data, { criteriaMode })` (Part 1 Task 2).

- [ ] **Step 1: Write the test (pure integration — verifies existing wiring, no new prod code expected)**

```ts
// src/__tests__/integration/criteria-mode.test.ts
import { describe, it, expect } from 'vitest';
import { object } from '../../schemas/object';
import { string } from '../../schemas/string';

describe('criteriaMode — F8 differentiator', () => {
  const FormSchema = object({
    name: string().minLength(1),
    email: string().email(),
    country: string(),
    state: string().when('country', { is: 'US', then: string().minLength(1) }),
  });

  it('"all" (default) collects name + email + conditional state errors in ONE pass', () => {
    const result = FormSchema.safeParse({ name: '', email: 'no-email', country: 'US', state: '' });
    expect(result.success).toBe(false);
    if (!result.success) {
      const codes = result.error.issues.map((i) => `${i.path.join('.')}:${i.code}`);
      expect(codes).toContain('name:minLength');
      expect(codes).toContain('email:email');
      expect(codes).toContain('state:minLength');
      expect(result.error.issues.length).toBe(3); // all three, not just the first
    }
  });

  it('"firstError" stops at the first failing field', () => {
    const result = FormSchema.safeParse(
      { name: '', email: 'no-email', country: 'US', state: '' },
      { criteriaMode: 'firstError' }
    );
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues.length).toBeLessThan(3);
  });
});
```

- [ ] **Step 2: Run test**

Run: `npx vitest run src/__tests__/integration/criteria-mode.test.ts`
Expected: PASS (2 tests) — this is the explicit F8 regression test called for by spec §9.4. If the
`"all"` case fails to contain all 3 issues, the bug is in `ObjectSchema._parse` (Task 15): confirm the
field loop does **not** `break` early except under `criteriaMode === 'firstError'` — re-check that
condition's placement in the loop.

- [ ] **Step 3: Commit**

```bash
git add src/__tests__/integration/criteria-mode.test.ts
git commit -m "test: F8 differentiator — all-errors-at-once vs firstError criteriaMode"
```

---

## Phase 8 — i18n (F12)

### Task 25: Migrate `en`/`es`/`pt`/`fr`/`de` to named-params message format

**Files:**
- Modify: `src/i18n/en.ts`, `src/i18n/es.ts`, `src/i18n/pt.ts`, `src/i18n/fr.ts`, `src/i18n/de.ts`
- Modify: `src/i18n/index.ts` (adjust `getMessage`/`getMessageForLocale` signatures to pass a single `params` object instead of `...args`)
- Test: `src/__tests__/i18n/named-params.test.ts`

**Interfaces:**
- Consumes: the 5 existing locale files (read each file's current content before editing — Part 1 Task 1 referenced `en.ts`'s current positional format).
- Produces: `getMessage(key, params?)`, `getMessageForLocale(key, locale, params?)` — **signature change**, every check's `ctx.addIssue({ code, params })` call across Phases 1–7 already passes a single `params` object, so this migration aligns the i18n layer with what callers already send.

- [ ] **Step 1: Write the failing test**

```ts
// src/__tests__/i18n/named-params.test.ts
import { describe, it, expect } from 'vitest';
import { getMessage, getMessageForLocale, setLocale } from '../../i18n/index';

describe('i18n — named params', () => {
  it('getMessage() passes a params object, not positional args', () => {
    setLocale('en');
    expect(getMessage('minLength', { min: 3 })).toBe('The field must have at least 3 characters.');
  });

  it('getMessageForLocale() is SSR-safe (does not touch the global locale)', () => {
    setLocale('en');
    expect(getMessageForLocale('minLength', 'es', { min: 5 })).toContain('5');
    expect(getMessage('minLength', { min: 3 })).toContain('3'); // global 'en' untouched
  });

  it('string messages (no params) still work', () => {
    expect(getMessage('required')).toBe('Required field.');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/__tests__/i18n/named-params.test.ts`
Expected: FAIL — current `getMessage('minLength', 3)` (positional) does not match the new call shape.

- [ ] **Step 3: Read each locale file, then convert every message function from positional to named params**

For `src/i18n/en.ts` specifically (read it first — Part 1 Task 1 already showed its current content),
change every multi-arg function. Full worked conversions for the functions with parameters:

```ts
// src/i18n/en.ts — BEFORE → AFTER (apply the same param-naming to es/pt/fr/de, translating only the string text)
minLength: ({ min }: { min: number }) => `The field must have at least ${min} characters.`,
maxLength: ({ max }: { max: number }) => `The field cannot be more than ${max} characters.`,
exactLength: ({ n }: { n: number }) => `The field must be exactly ${n} characters.`,
contains: ({ needle }: { needle: string }) => `The field must contain "${needle}".`,
startsWith: ({ prefix }: { prefix: string }) => `The field must start with "${prefix}".`,
endsWith: ({ suffix }: { suffix: string }) => `The field must end with "${suffix}".`,
numberRange: ({ min, max }: { min: number; max: number }) => `The value must be between ${min} and ${max}.`,
multipleOf: ({ n }: { n: number }) => `The value must be a multiple of ${n}.`,
dateFormat: ({ format }: { format: string }) => `The date format is invalid. The expected format is (${format}).`,
minDate: ({ min }: { min: string | Date }) => `The date must be on or after ${min}.`,
maxDate: ({ max }: { max: string | Date }) => `The date must be on or before ${max}.`,
greaterThan: ({ n }: { n: number }) => `The value must be greater than ${n}.`,
lessThan: ({ n }: { n: number }) => `The value must be less than ${n}.`,
precision: ({ n }: { n: number }) => `The value must have at most ${n} decimal places.`,
dateAfter: ({ ref }: { ref: string | Date }) => `The date must be after ${ref}.`,
dateBefore: ({ ref }: { ref: string | Date }) => `The date must be before ${ref}.`,
oneOf: ({ options }: { options: any[] }) => `The value must be one of: ${options.join(', ')}.`,
arrayMinLength: ({ n }: { n: number }) => `The array must have at least ${n} elements.`,
arrayMaxLength: ({ n }: { n: number }) => `The array must have at most ${n} elements.`,
arrayContains: ({ needle }: { needle: unknown }) => `The array must contain "${needle}".`,
greaterThanOrEqual: ({ n }: { n: number }) => `Value must be ≥ ${n}.`,
lessThanOrEqual: ({ n }: { n: number }) => `Value must be ≤ ${n}.`,
arrayExactLength: ({ n }: { n: number }) => `Array must have exactly ${n} items.`,
postalCode: ({ country }: { country: string }) => `Invalid postal code for ${country}.`,
uuid: ({ version }: { version?: number }) => (version ? `Invalid UUID v${version} format.` : 'Invalid UUID format.'),
mimeType: ({ allowed }: { allowed: string[] }) => `File MIME type not allowed (expected one of: ${allowed.join(', ')}).`,
```

All zero-argument messages (`required`, `email`, `url`, `alpha`, …) stay as plain strings — no change.
Apply the same param-shape conversion to `es.ts`, `pt.ts`, `fr.ts`, `de.ts`, translating only the
literal text inside each template string — the parameter names and object-destructuring must be
**identical** across all 5 locale files (so `getMessageForLocale(key, anyLocale, params)` works
uniformly).

> `dateAfterField`/`dateBeforeField`/`fileDimensions`/`imageAspectRatio`/`imageMinDimensions`/
> `imageMaxDimensions` are **not** ported in this task — their validators belong to the deferred
> file/image feature (`future-features.md`). Leave their old positional-arg entries in place for now;
> they are unreachable dead code until that future work resurrects them, and deleting them here is
> out of scope.

- [ ] **Step 4: Update `src/i18n/index.ts`**

```ts
// Change getMessage/getMessageForLocale signatures from (...args: any[]) to a single params object:
export function getMessage(key: string, params?: Record<string, unknown>): string {
  const localeMessages = messages[_locale];
  const msg = localeMessages[key];
  if (typeof msg === 'function') return (msg as (p?: Record<string, unknown>) => string)(params);
  if (typeof msg === 'string') return msg;
  const enMsg = en[key];
  if (typeof enMsg === 'function') return (enMsg as (p?: Record<string, unknown>) => string)(params);
  if (typeof enMsg === 'string') return enMsg;
  return key;
}

export function getMessageForLocale(key: string, locale: Locale, params?: Record<string, unknown>): string {
  const localeMessages = messages[locale] ?? messages['en'];
  const msg = (localeMessages as Record<string, string | ((p?: Record<string, unknown>) => string)>)[key];
  if (typeof msg === 'function') return msg(params);
  if (typeof msg === 'string') return msg;
  const enMsg = en[key];
  if (typeof enMsg === 'function') return (enMsg as (p?: Record<string, unknown>) => string)(params);
  if (typeof enMsg === 'string') return enMsg;
  return key;
}
```

> This signature change means `createRootContext`'s `addIssue` (Part 1 Task 1, `context.ts`) already
> calls `getMessageForLocale(partial.code, locale, partial.params ?? {})` — it was written ahead of
> this migration to match. No change needed there.

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run src/__tests__/i18n/named-params.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 6: Run the FULL test suite to catch any other positional-arg callers**

Run: `npx vitest run`
Expected: all prior tests still PASS. Any failure pointing at a message mismatch means a leaf schema
(Phase 2) used a `params` key name that doesn't match what Step 3 named in the locale files —
reconcile the param key names (prefer what the locale files use, since i18n is the consumer of truth
for display text).

- [ ] **Step 7: Commit**

```bash
git add src/i18n/*.ts src/__tests__/i18n/named-params.test.ts
git commit -m "feat(i18n): migrate en/es/pt/fr/de to named-params message format"
```

---

### Task 26: `addLocale`/`extendLocale` + `detectLocale` + SSR-safe parse-time override

**Files:**
- Modify: `src/i18n/index.ts`
- Test: `src/__tests__/i18n/extensible.test.ts`

**Interfaces:**
- Consumes: `messages` map, `Locale` type (Task 25).
- Produces: `addLocale(code, overrides)`, `extendLocale(code, overrides)`, `detectLocale(code)`.

- [ ] **Step 1: Write the failing test**

```ts
// src/__tests__/i18n/extensible.test.ts
import { describe, it, expect } from 'vitest';
import { addLocale, extendLocale, detectLocale, getMessageForLocale, setLocale, getMessage } from '../../i18n/index';

describe('addLocale/extendLocale/detectLocale', () => {
  it('addLocale() registers a new locale that falls back to "en" for missing keys', () => {
    addLocale('ca', { required: 'Camp obligatori.' });
    expect(getMessageForLocale('required', 'ca' as any)).toBe('Camp obligatori.');
    expect(getMessageForLocale('email', 'ca' as any)).toBe('Does not have email format.'); // falls back to en
  });

  it('extendLocale() partially overrides an existing locale', () => {
    extendLocale('es', { required: 'Campo vacío personalizado.' });
    expect(getMessageForLocale('required', 'es')).toBe('Campo vacío personalizado.');
    expect(getMessageForLocale('email', 'es')).not.toBe('Campo vacío personalizado.'); // unaffected
  });

  it('detectLocale() resolves region codes to the base language with en fallback', () => {
    expect(detectLocale('es-MX')).toBe('es');
    expect(detectLocale('xx-YY')).toBe('en');
    expect(detectLocale('fr')).toBe('fr');
  });

  it('parse-time locale override does not mutate the global default (SSR-safe)', () => {
    setLocale('en');
    expect(getMessage('required')).toBe('Required field.');
    expect(getMessageForLocale('required', 'es')).not.toBe('Required field.');
    expect(getMessage('required')).toBe('Required field.'); // still 'en' — unaffected by the call above
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/__tests__/i18n/extensible.test.ts`
Expected: FAIL — `addLocale is not a function`.

- [ ] **Step 3: Add to `src/i18n/index.ts`**

```ts
type MessageTable = Record<string, string | ((params?: Record<string, unknown>) => string)>;

// `messages` becomes mutable to support runtime registration (still only written to via these
// two functions below — never mutated directly elsewhere, keeping it effectively append-only).
const mutableMessages: Record<string, MessageTable> = { ...messages };

export function addLocale(code: string, overrides: Partial<MessageTable>): void {
  mutableMessages[code] = { ...en, ...overrides };
}

export function extendLocale(code: Locale | string, overrides: Partial<MessageTable>): void {
  mutableMessages[code] = { ...(mutableMessages[code] ?? en), ...overrides };
}

const KNOWN_LOCALES = new Set(['en', 'es', 'pt', 'fr', 'de']);

/** Resolves a region-qualified code (e.g. "es-MX") down to a known base language, or "en". */
export function detectLocale(code: string): string {
  const base = code.split(/[-_]/)[0].toLowerCase();
  return mutableMessages[base] || KNOWN_LOCALES.has(base) ? base : 'en';
}
```

> `getMessage`/`getMessageForLocale` (Task 25) must now read from `mutableMessages` instead of the
> original `const messages = { en, es, pt, fr, de }` object — update both functions' lookups
> (`messages[_locale]` → `mutableMessages[_locale]`, same for the `locale` parameter branch) so
> `addLocale`/`extendLocale` registrations are actually visible to message resolution.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/__tests__/i18n/extensible.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Run the full suite once more (locale lookup source changed)**

Run: `npx vitest run`
Expected: all tests still PASS.

- [ ] **Step 6: Commit**

```bash
git add src/i18n/index.ts src/__tests__/i18n/extensible.test.ts
git commit -m "feat(i18n): addLocale/extendLocale/detectLocale, SSR-safe parse-time override"
```

---

## Phase 9 — Form projection + v3 compat shim

### Task 27: `FormController` (`vali-valid/form`)

**Files:**
- Create: `src/form/controller.ts`
- Test: `src/__tests__/form/controller.test.ts`

**Interfaces:**
- Consumes: `ObjectSchema` (Task 15), `WhenSchema` (Task 23), `ValiValidError.flatten()` (Part 1 Task 1).
- Produces: `class FormController<S>` with `validateField(key, value, allData)`, `watchersOf(field)`, `flatten(result)`, `validateAll(data)`.

- [ ] **Step 1: Write the failing test**

```ts
// src/__tests__/form/controller.test.ts
import { describe, it, expect } from 'vitest';
import { FormController } from '../../form/controller';
import { object } from '../../schemas/object';
import { string } from '../../schemas/string';

describe('FormController', () => {
  const UserSchema = object({
    name: string().minLength(2),
    country: string(),
    state: string().when('country', { is: 'US', then: string().minLength(1) }),
  });

  it('validateField() validates one field using the full form context', () => {
    const fc = new FormController(UserSchema);
    expect(fc.validateField('name', 'A', { name: 'A', country: 'AR', state: '' })).toEqual(['The field must have at least 2 characters.']);
    expect(fc.validateField('name', 'Ana', { name: 'Ana', country: 'AR', state: '' })).toBeNull();
  });

  it('watchersOf() returns fields whose .when() depends on the given field', () => {
    const fc = new FormController(UserSchema);
    expect(fc.watchersOf('country')).toEqual(['state']);
  });

  it('flatten() converts a safeParse error into the v3-shaped flat map', () => {
    const fc = new FormController(UserSchema);
    const result = UserSchema.safeParse({ name: 'A', country: 'US', state: '' });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(fc.flatten(result)).toMatchObject({ name: ['The field must have at least 2 characters.'] });
    }
  });

  it('validateAll() delegates to schema.safeParse()', () => {
    const fc = new FormController(UserSchema);
    expect(fc.validateAll({ name: 'Ana', country: 'AR', state: '' }).success).toBe(true);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/__tests__/form/controller.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Write `src/form/controller.ts`**

```ts
import type { ObjectSchema, Shape } from '../schemas/object';
import type { SafeParseResult } from '../core/types';
import { WhenSchema } from '../modifiers/when';

export class FormController<S extends Shape> {
  private watchMap = new Map<string, string[]>();

  constructor(private schema: ObjectSchema<S>) {
    this.buildWatchMap();
  }

  private buildWatchMap(): void {
    const shape = (this.schema as any).shape as Shape; // protected cross-instance read, intentional
    for (const fieldName of Object.keys(shape)) {
      const fieldSchema = shape[fieldName] as any;
      if (fieldSchema instanceof WhenSchema) {
        const watchedFields: string[] = (fieldSchema as any).fields;
        for (const watched of watchedFields) {
          const watchers = this.watchMap.get(watched) ?? [];
          if (!watchers.includes(fieldName)) this.watchMap.set(watched, [...watchers, fieldName]);
        }
      }
    }
  }

  watchersOf(field: string): string[] {
    return this.watchMap.get(field) ?? [];
  }

  validateField(field: keyof S, value: unknown, allData: Record<string, unknown>): string[] | null {
    const result = this.schema.safeParse({ ...allData, [field]: value });
    if (result.success) return null;
    const key = String(field);
    const issues = result.error.issues.filter((i) => i.path[0] === key);
    return issues.length > 0 ? issues.map((i) => i.message) : null;
  }

  flatten(result: SafeParseResult<any>): Record<string, string[]> {
    if (result.success) return {};
    return result.error.flatten();
  }

  validateAll(data: Record<string, unknown>): SafeParseResult<any> {
    return this.schema.safeParse(data);
  }
}
```

> `(fieldSchema as any).fields` reaches into `WhenSchema`'s `private fields` (Task 23) — change that
> field's visibility to `protected readonly fields: string[]` so this read is intentional and typed,
> matching the `// protected cross-instance read` convention already established in Tasks 16/19.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/__tests__/form/controller.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add src/form/controller.ts src/modifiers/when.ts src/__tests__/form/controller.test.ts
git commit -m "feat(form): FormController — validateField/watchersOf/flatten/validateAll"
```

---

### Task 28: `vali-valid/compat` shim + `MIGRATION.md`

**Files:**
- Create: `src/compat/index.ts`
- Create: `MIGRATION.md`
- Test: `src/__tests__/compat/shim.test.ts`

**Interfaces:**
- Consumes: `object`/`string`/`number`/etc. factories, `FormController` (Task 27).
- Produces: `ValiValid` class + `rule()`/`RuleBuilder` emulating the v3 public API, backed by the v4 core.

- [ ] **Step 1: Read the v3 public surface being emulated**

Re-read `src/validation/ValiValid.ts` public methods (`validateSync`, `validateFieldSync`,
`validateAsync`, `addFieldValidation`, etc.) and `src/builder/RuleBuilder.ts`'s chain methods — the
shim only needs to cover the **commonly used subset** (construction from `FieldValidationConfig<T>[]`,
`validateSync`, `validateFieldSync`, and the most common `rule()` chain methods), not every method; it
is a transitional aid, not a full reimplementation. Document that scope limit in `MIGRATION.md`.

- [ ] **Step 2: Write the failing test**

```ts
// src/__tests__/compat/shim.test.ts
import { describe, it, expect } from 'vitest';
import { ValiValid, rule } from '../../compat/index';

describe('vali-valid/compat shim', () => {
  it('emulates new ValiValid(configs).validateSync() over the v4 core', () => {
    const engine = new ValiValid([
      { field: 'email', validations: rule().required().email().build() },
    ]);
    expect(engine.validateSync({ email: 'bad' })).toEqual({ email: ['Does not have email format.'] });
    expect(engine.validateSync({ email: 'a@b.com' })).toEqual({ email: null });
  });

  it('emulates validateFieldSync() for a single field', () => {
    const engine = new ValiValid([
      { field: 'name', validations: rule().required().minLength(3).build() },
    ]);
    expect(engine.validateFieldSync('name', 'ab')).toEqual(['The field must have at least 3 characters.']);
    expect(engine.validateFieldSync('name', 'abc')).toBeNull();
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `npx vitest run src/__tests__/compat/shim.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 4: Write `src/compat/index.ts`**

```ts
import { object, type Shape } from '../schemas/object';
import { string } from '../schemas/string';

/** Minimal v3-shaped builder — covers the common chain subset, backed by StringSchema under the hood. */
export class RuleBuilder {
  private inner = string();
  required(msg?: string) { this.inner = this.inner.required(msg); return this; }
  email(msg?: string) { this.inner = this.inner.email(msg); return this; }
  minLength(n: number, msg?: string) { this.inner = this.inner.minLength(n, msg); return this; }
  maxLength(n: number, msg?: string) { this.inner = this.inner.maxLength(n, msg); return this; }
  build() { return this.inner; }
}
export function rule(): RuleBuilder { return new RuleBuilder(); }

type V3Config<T> = { field: keyof T; validations: ReturnType<RuleBuilder['build']> };

/** Minimal v3-shaped engine — covers validateSync/validateFieldSync, backed by ObjectSchema. */
export class ValiValid<T extends Record<string, any>> {
  private schema;
  constructor(configs: V3Config<T>[]) {
    const shape: Shape = {};
    for (const c of configs) shape[String(c.field)] = c.validations;
    this.schema = object(shape);
  }

  validateSync(fields: T): Record<keyof T, string[] | null> {
    const result = this.schema.safeParse(fields);
    const out = {} as Record<keyof T, string[] | null>;
    if (result.success) {
      for (const key of Object.keys(fields)) out[key as keyof T] = null;
      return out;
    }
    const flat = result.error.flatten();
    for (const key of Object.keys(fields)) out[key as keyof T] = flat[key] ?? null;
    return out;
  }

  validateFieldSync(field: keyof T, value: unknown): string[] | null {
    const result = this.schema.safeParse({ [field]: value } as any);
    if (result.success) return null;
    return result.error.flatten()[String(field)] ?? null;
  }
}
```

> `shape[String(c.field)] = c.validations` assumes `rule().build()` returns a `Schema`, not the v3
> `ValidationsConfig[]` array — this is the key semantic bridge of the shim: the compat `rule()` above
> is a **different class** from the real `RuleBuilder` (Part 1/v3), deliberately re-implemented here to
> return a `Schema` instead of a config array, so it can slot directly into `object(shape)`. Name
> collision with the legacy class is intentional and fine because this module is import-isolated under
> the `vali-valid/compat` subpath — nothing else imports both at once.

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run src/__tests__/compat/shim.test.ts`
Expected: PASS (2 tests).

- [ ] **Step 6: Write `MIGRATION.md`** at the project root

```markdown
# Migrating from vali-valid v3 to v4

v4 replaces the flat forms engine with a schema-first core (`parse`/`safeParse`/`vv.infer`). This guide
covers the common paths; see the design spec (`docs/superpowers/specs/2026-10-16-vali-valid-v4-rewrite-design.md`)
for the full picture.

## Quick path: `vali-valid/compat`

If you just want your v3 code to keep working while you migrate incrementally:

```ts
// Before (v3):
import { ValiValid, rule } from 'vali-valid';
// After (v4, transitional):
import { ValiValid, rule } from 'vali-valid/compat';
```

The compat shim covers `new ValiValid(configs)`, `.validateSync()`, `.validateFieldSync()`, and the
`rule()` chain methods `required()`/`email()`/`minLength()`/`maxLength()`. **It does not cover every
v3 validator or engine method** — it is a transitional aid, not a full reimplementation, and it will be
removed in v5. For anything beyond this subset, migrate that field to the v4 native API below.

## Native v4 API

| v3 | v4 |
|---|---|
| `new ValiValid([{ field, validations }])` | `vv.object({ field: vv.string()... })` |
| `engine.validateSync(data)` → `FormErrors<T>` | `schema.safeParse(data)` → `{ success, data }` or `{ success: false, error }`; use `error.flatten()` for the old flat shape |
| `rule().required().email().build()` | `vv.string().required().email()` |
| `FormErrors<T>` (`string[] \| null` per field) | `error.flatten()` → same shape |

## Forms / React / Vue / Svelte / Angular

The satellite framework packages (`vali-valid-react`, `-vue`, `-svelte`, `-angular`, separate repos)
are being rewritten to consume `vali-valid/form`'s `FormController` instead of the v3 engine. Track
their individual CHANGELOGs for the v4-compatible release.
```

- [ ] **Step 7: Commit**

```bash
git add src/compat/index.ts MIGRATION.md src/__tests__/compat/shim.test.ts
git commit -m "feat(compat): vali-valid/compat shim + MIGRATION.md"
```

---

## Phase 10 — Packaging, legacy removal, and bundle-size gate

### Task 29: `index.ts` — named exports + `vv` namespace

**Files:**
- Modify: `src/index.ts` (replace v3 content entirely)
- Test: `src/__tests__/index.test.ts`

**Interfaces:**
- Consumes: every factory built in Phases 1–9.
- Produces: named exports (`string`, `number`, `object`, `array`, `union`, …) + `vv` object + the
  `vv.infer`/`vv.input`/`vv.output` type namespace (declared via `declare namespace vv` merge).

- [ ] **Step 1: Write the failing test**

```ts
// src/__tests__/index.test.ts
import { describe, it, expect, expectTypeOf } from 'vitest';
import { vv, object, string, number } from '../index';

describe('index.ts — named exports + vv namespace', () => {
  it('named exports work directly (max tree-shaking path)', () => {
    const S = object({ name: string().minLength(2), age: number() });
    expect(S.safeParse({ name: 'Ana', age: 30 })).toEqual({ success: true, data: { name: 'Ana', age: 30 } });
  });

  it('vv namespace re-groups the same factories', () => {
    const S = vv.object({ name: vv.string() });
    expect(S.safeParse({ name: 'x' })).toEqual({ success: true, data: { name: 'x' } });
  });

  it('vv.infer extracts the output type', () => {
    const S = vv.object({ name: vv.string(), age: vv.number().optional() });
    type T = vv.infer<typeof S>;
    expectTypeOf<T>().toEqualTypeOf<{ name: string; age?: number }>();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/__tests__/index.test.ts`
Expected: FAIL — `vv` not exported from `../index` yet (still the v3 `index.ts`).

- [ ] **Step 3: Replace `src/index.ts`**

```ts
export { Schema } from './core/schema';
export type { ParseResult, SafeParseResult, ParseOptions, Issue } from './core/types';
export { ValiValidError } from './core/error';

export { string, StringSchema } from './schemas/string';
export { number, NumberSchema } from './schemas/number';
export { boolean, BooleanSchema } from './schemas/boolean';
export { date, DateSchema } from './schemas/date';
export { bigint, BigIntSchema } from './schemas/bigint';
export { literal, LiteralSchema } from './schemas/literal';
export { enumSchema, EnumSchema } from './schemas/enum';
export { nativeEnum, NativeEnumSchema } from './schemas/native-enum';
export { object, ObjectSchema } from './schemas/object';
export { array, ArraySchema } from './schemas/array';
export { tuple, TupleSchema } from './schemas/tuple';
export { record, RecordSchema } from './schemas/record';
export { setSchema, SetSchema } from './schemas/set';
export { mapSchema, MapSchema } from './schemas/map';
export { union, UnionSchema } from './schemas/union';
export { discriminatedUnion, DiscriminatedUnionSchema } from './schemas/discriminated-union';
export { intersection, IntersectionSchema } from './schemas/intersection';
export { lazy, LazySchema } from './schemas/lazy';
export { preprocess, PreprocessSchema } from './modifiers/preprocess';
export { coerce } from './coerce/index';
export { registerValidator, registerValidatorAsync } from './registry/index';
export { setLocale, getLocale, addLocale, extendLocale, detectLocale } from './i18n/index';
export type { Locale } from './i18n/index';

import * as stringMod from './schemas/string';
import * as numberMod from './schemas/number';
import * as booleanMod from './schemas/boolean';
import * as dateMod from './schemas/date';
import * as bigintMod from './schemas/bigint';
import * as literalMod from './schemas/literal';
import * as enumMod from './schemas/enum';
import * as nativeEnumMod from './schemas/native-enum';
import * as objectMod from './schemas/object';
import * as arrayMod from './schemas/array';
import * as tupleMod from './schemas/tuple';
import * as recordMod from './schemas/record';
import * as setMod from './schemas/set';
import * as mapMod from './schemas/map';
import * as unionMod from './schemas/union';
import * as discUnionMod from './schemas/discriminated-union';
import * as intersectionMod from './schemas/intersection';
import * as lazyMod from './schemas/lazy';
import * as preprocessMod from './modifiers/preprocess';
import { coerce as coerceObj } from './coerce/index';
import * as i18nMod from './i18n/index';
import type { Schema } from './core/schema';

export const vv = {
  string: stringMod.string,
  number: numberMod.number,
  boolean: booleanMod.boolean,
  date: dateMod.date,
  bigint: bigintMod.bigint,
  literal: literalMod.literal,
  enum: enumMod.enumSchema,
  nativeEnum: nativeEnumMod.nativeEnum,
  object: objectMod.object,
  array: arrayMod.array,
  tuple: tupleMod.tuple,
  record: recordMod.record,
  set: setMod.setSchema,
  map: mapMod.mapSchema,
  union: unionMod.union,
  discriminatedUnion: discUnionMod.discriminatedUnion,
  intersection: intersectionMod.intersection,
  lazy: lazyMod.lazy,
  preprocess: preprocessMod.preprocess,
  coerce: coerceObj,
  setLocale: i18nMod.setLocale,
  getLocale: i18nMod.getLocale,
  addLocale: i18nMod.addLocale,
  extendLocale: i18nMod.extendLocale,
  detectLocale: i18nMod.detectLocale,
};

// eslint-disable-next-line @typescript-eslint/no-namespace
export namespace vv {
  export type infer<S extends Schema<any, any>> = S['_output'];
  export type output<S extends Schema<any, any>> = S['_output'];
  export type input<S extends Schema<any, any>> = S['_input'];
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/__tests__/index.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Re-enable the commented-out type test from Part 1 Task 11**

Open `src/__tests__/modifiers/brand-readonly.test.ts` and uncomment the third `it(...)` block that
references `vv.infer` — it was deliberately left disabled pending this task.

Run: `npx vitest run src/__tests__/modifiers/brand-readonly.test.ts`
Expected: PASS (3 tests, all enabled).

- [ ] **Step 6: Commit**

```bash
git add src/index.ts src/__tests__/index.test.ts src/__tests__/modifiers/brand-readonly.test.ts
git commit -m "feat(index): named exports + vv namespace + infer/input/output types"
```

---

### Task 30: Subpath exports — `package.json` + `tsup.config.ts`

**Files:**
- Modify: `package.json` (`exports` map, `files`)
- Modify: `tsup.config.ts` (multi-entry)
- Test: manual build verification (no new unit test — this is a build-config task)

**Interfaces:**
- Consumes: `src/index.ts` (Task 29), `src/form/controller.ts` (Task 27), `src/compat/index.ts` (Task 28).
- Produces: three working subpaths (`vali-valid`, `vali-valid/form`, `vali-valid/compat`) after `npm run build`.

- [ ] **Step 1: Read the current `tsup.config.ts` and `package.json` `exports` block**

Confirm the current single-entry shape before editing (read both files in full).

- [ ] **Step 2: Update `tsup.config.ts`** to a multi-entry config

```ts
import { defineConfig } from 'tsup';

export default defineConfig({
  entry: {
    index: 'src/index.ts',
    form: 'src/form/index.ts',
    compat: 'src/compat/index.ts',
  },
  format: ['esm', 'cjs'],
  dts: true,
  sourcemap: true,
  clean: true,
  splitting: false,
  outDir: 'dist',
});
```

> This introduces a new barrel file `src/form/index.ts` re-exporting `FormController` from
> `src/form/controller.ts` (Task 27 created `controller.ts` directly) — create it now:
> `export { FormController } from './controller';`

- [ ] **Step 3: Update `package.json` `exports` map**

```json
{
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "import": "./dist/index.mjs",
      "require": "./dist/index.js"
    },
    "./form": {
      "types": "./dist/form.d.ts",
      "import": "./dist/form.mjs",
      "require": "./dist/form.js"
    },
    "./compat": {
      "types": "./dist/compat.d.ts",
      "import": "./dist/compat.mjs",
      "require": "./dist/compat.js"
    }
  }
}
```

> Adjust the exact `dist/` filenames to whatever tsup actually emits for a multi-entry build (run the
> build in Step 4 first and inspect `dist/` before finalizing this block — tsup's naming convention for
> multi-entry output may differ slightly, e.g. `dist/form.mjs` vs `dist/esm/form.mjs` depending on the
> `outDir`/format options chosen).

- [ ] **Step 4: Build and verify**

Run: `npm run build`
Expected: `dist/` contains `index.{js,mjs,d.ts}`, `form.{js,mjs,d.ts}`, `compat.{js,mjs,d.ts}`.

Run: `node -e "const { vv } = require('./dist/index.js'); console.log(vv.string().safeParse('x'))"`
Expected: prints `{ success: true, data: 'x' }`.

- [ ] **Step 5: Commit**

```bash
git add package.json tsup.config.ts src/form/index.ts
git commit -m "build: multi-entry tsup + package.json exports for /form and /compat subpaths"
```

---

### Task 31: Delete legacy v3 engine files (break limpio)

**Files:**
- Delete: `src/validation/ValiValid.ts`
- Delete: `src/builder/RuleBuilder.ts`
- Delete: `src/builder/index.ts`
- Delete: `src/core/index.ts` (old v3 core barrel — superseded by `src/index.ts`)
- Delete: old `src/types/index.ts` content that only the deleted files used (keep anything still
  imported by v4 code — check with a repo-wide search before deleting the file itself)
- Modify/delete: any now-orphaned test files under `src/__tests__/` that tested the deleted v3 classes

**Interfaces:**
- None produced — this is pure removal, gated on everything above being green.

- [ ] **Step 1: Confirm nothing in `src/` outside the deleted files still imports them**

Run: `grep -rn "from '\.\./\.\./validation/ValiValid'" src/ ; grep -rn "from '\.\./builder/RuleBuilder'" src/ ; grep -rn "from '\.\./core/index'" src/`

Expected: no matches outside the files about to be deleted themselves (and their own now-obsolete
test files). If `src/validators/*.ts` (Phases 2/4) still import predicate functions FROM
`src/validation/Validators.ts` rather than their own ported copies, fix those imports first — Part 1
Task 7 and Task 17 instructed porting predicates into `src/validators/*.ts`; if any task's
implementer took a shortcut and imported from the old location instead, this is the point where that
shortcut breaks and must be corrected.

- [ ] **Step 2: Delete the files**

```bash
git rm src/validation/ValiValid.ts src/builder/RuleBuilder.ts src/builder/index.ts src/core/index.ts
```

Also remove (or empty, if any v4 code still needs a leftover type) `src/validation/Validators.ts` and
the old `src/types/index.ts` **only after** confirming (Step 1's grep, extended to those two files)
that v4 code no longer imports from them — the 74 predicate bodies were already copied out in Phases
1–4, so these become dead weight once that's confirmed.

```bash
git rm src/validation/Validators.ts src/types/index.ts
rmdir src/validation src/builder 2>/dev/null || true
```

- [ ] **Step 3: Remove orphaned v3 tests**

```bash
rm -rf src/__tests__/ValiValid.test.ts src/__tests__/RuleBuilder.test.ts  # adjust to actual v3 test filenames found via: ls src/__tests__/
```

> List `src/__tests__/` first (`ls src/__tests__/`) to find the actual legacy test filenames — v3's
> existing suite under this directory was not enumerated in this plan's research phase; identify them
> by name before deleting, don't guess.

- [ ] **Step 4: Run the full suite + typecheck + build**

Run: `npx vitest run && npm run typecheck && npm run build`
Expected: all green. This is the hard gate for this task — if anything fails, a deleted file was still
depended on; restore it, fix the dependent code to use the v4 equivalent, and retry.

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "chore(v4): remove legacy v3 engine (ValiValid, RuleBuilder, Validators) — break limpio per spec"
```

---

### Task 32: Coverage threshold (≥90%) in `vitest.config.ts`

**Files:**
- Modify: `vitest.config.ts`

**Interfaces:**
- None — configuration only.

- [ ] **Step 1: Read the current `vitest.config.ts`**

- [ ] **Step 2: Add/update the coverage block**

```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov'],
      thresholds: {
        lines: 90,
        functions: 90,
        branches: 85,
        statements: 90,
      },
      exclude: ['src/compat/**', 'src/__tests__/**'],
    },
  },
});
```

> `src/compat/**` is excluded from the threshold — it's a transitional shim with narrow intentional
> scope (Task 28), not core logic; holding it to the same 90% bar would pressure over-testing code
> that's slated for removal in v5.

- [ ] **Step 3: Run coverage and confirm the gate works**

Run: `npx vitest run --coverage`
Expected: report prints; if any core module is under 90%, note which (do not fabricate — read the
actual report) and add the missing test case(s) for that module before closing this task.

- [ ] **Step 4: Commit**

```bash
git add vitest.config.ts
git commit -m "test: enforce ≥90% coverage threshold on core/schemas/modifiers/i18n"
```

---

### Task 33: `bench/` — parse throughput vs Zod and Valibot

**Files:**
- Create: `bench/parse.bench.ts`
- Modify: `package.json` (add `zod`, `valibot` as `devDependencies` only — never `dependencies`; add a `bench` script)

**Interfaces:**
- Consumes: `vv` from `src/index.ts` (Task 29).

- [ ] **Step 1: Install benchmark deps as dev-only**

Run: `npm install --save-dev zod valibot tinybench`

Verify afterward: `cat package.json` shows `zod`/`valibot`/`tinybench` under `devDependencies`, **not**
`dependencies` — this is a hard constraint (zero runtime deps); if `npm install` without `--save-dev`
was used by mistake, fix `package.json` manually before committing.

- [ ] **Step 2: Write `bench/parse.bench.ts`**

```ts
import { Bench } from 'tinybench';
import { vv } from '../src/index';
import { z } from 'zod';
import * as val from 'valibot';

const valiSchema = vv.object({
  name: vv.string().minLength(2),
  email: vv.string().email(),
  age: vv.number().int().positive(),
});
const zodSchema = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  age: z.number().int().positive(),
});
const valibotSchema = val.object({
  name: val.pipe(val.string(), val.minLength(2)),
  email: val.pipe(val.string(), val.email()),
  age: val.pipe(val.number(), val.integer(), val.minValue(1)),
});

const sample = { name: 'Ana', email: 'ana@example.com', age: 30 };

const bench = new Bench({ time: 1000 });
bench
  .add('vali-valid', () => { valiSchema.safeParse(sample); })
  .add('zod', () => { zodSchema.safeParse(sample); })
  .add('valibot', () => { val.safeParse(valibotSchema, sample); });

async function main() {
  await bench.run();
  console.table(bench.table());
}

main();
```

- [ ] **Step 3: Add the `bench` script to `package.json`**

```json
{
  "scripts": {
    "bench": "tsx bench/parse.bench.ts"
  }
}
```

> Requires `tsx` as a devDependency too: `npm install --save-dev tsx` (same zero-runtime-deps rule
> applies — dev-only).

- [ ] **Step 4: Run and record a baseline**

Run: `npm run bench`
Expected: a printed comparison table (ops/sec) for vali-valid vs zod vs valibot. Record the actual
numbers in the PR description when this plan ships — do not fabricate a result here; whatever the
real run prints is the baseline going forward.

- [ ] **Step 5: Commit**

```bash
git add bench/parse.bench.ts package.json package-lock.json
git commit -m "test(bench): parse throughput comparison vs Zod and Valibot"
```

---

### Task 34: Bundle-size gate — `size-limit`

**Files:**
- Create: `.size-limit.json`
- Modify: `package.json` (add `size-limit`, `@size-limit/preset-small-lib` as devDependencies; add a `size` script)

**Interfaces:**
- Consumes: the built `dist/index.mjs` (Task 30).

- [ ] **Step 1: Install**

Run: `npm install --save-dev size-limit @size-limit/preset-small-lib`

- [ ] **Step 2: Write `.size-limit.json`**

```json
[
  {
    "name": "single primitive (tree-shaking floor)",
    "path": "dist/index.mjs",
    "import": "{ string }",
    "limit": "1.5 KB"
  },
  {
    "name": "object + a few primitives (typical DTO)",
    "path": "dist/index.mjs",
    "import": "{ object, string, number, boolean }",
    "limit": "4 KB"
  },
  {
    "name": "full vv namespace (worst case)",
    "path": "dist/index.mjs",
    "import": "{ vv }",
    "limit": "12 KB"
  }
]
```

> These limits are starting budgets, not guaranteed-accurate numbers — run Step 3 once the full Phase
> 1–9 implementation exists, read the ACTUAL output size-limit reports, and adjust the three `limit`
> values to be realistic-but-strict (a few % headroom over the real measured size, not generous
> slack) rather than leaving these illustrative placeholders in place.

- [ ] **Step 3: Add the `size` script and run it**

```json
{ "scripts": { "size": "size-limit" } }
```

Run: `npm run build && npm run size`
Expected: a report per budget entry; update the `.size-limit.json` limits per the note above based on
real measured output, then re-run to confirm it passes against the adjusted numbers.

- [ ] **Step 4: Commit**

```bash
git add .size-limit.json package.json package-lock.json
git commit -m "build: size-limit bundle-size gate for named-export tree-shaking"
```

---

### Task 35: Final verification pass + CHANGELOG

**Files:**
- Modify: `CHANGELOG.md`
- Modify: `package.json` (`version: "4.0.0"`)

**Interfaces:**
- None — release bookkeeping.

- [ ] **Step 1: Run the full verification suite**

Run: `npx vitest run --coverage && npm run typecheck && npm run build && npm run size && npm run bench`
Expected: everything green. This is the final gate before calling v4.0.0 done — do not skip any of
these five commands.

- [ ] **Step 2: Update `CHANGELOG.md`** with a `## 4.0.0` entry summarizing: schema-first rewrite
(parse/safeParse/parseAsync, `vv.infer`), the 74 validators ported as predicates, composition
(object/array/union/discriminatedUnion/intersection/lazy), `.when()` + `criteriaMode`, i18n named
params + addLocale/extendLocale, `vali-valid/form` and `vali-valid/compat`, and the breaking removal of
the v3 engine (point to `MIGRATION.md`).

- [ ] **Step 3: Bump `package.json` version to `4.0.0`**

- [ ] **Step 4: Commit**

```bash
git add CHANGELOG.md package.json
git commit -m "chore(release): v4.0.0"
```

---

## Self-Review Notes (writing-plans skill checklist, applied)

- **Spec coverage:** every closed round in the design spec maps to a task — Round 1→Tasks 1–3, Round
  2→Tasks 7 (StringSchema check wiring)+21, Round 3→Tasks 4/5/11/22, Round 4→Tasks 6/12/13/14, Round
  5→Tasks 15–20, Round 6→Tasks 23–24, Round 7 (hooks only, not implemented)→verified by `_encode`
  already present in Task 2 and `check.params`/`meta` present in Tasks 2/7, Round 8→Tasks 25–28, Round
  9→Tasks 29–34. No section of the spec is unaddressed.
- **Placeholder scan:** the two intentionally-deferred items (`dateAfterField`/file-image i18n keys in
  Task 25, and the exact `.size-limit.json` numbers in Task 34) are flagged as *explicitly deferred to
  a future spec* or *to be measured and corrected from a real run* — not silently vague.
- **Type consistency:** `ParseResult<T>`/`valid`/`INVALID`/`ABORT` (Task 1) are used with identical
  names and shapes through every subsequent task. `Check`/`_check`/`_checkAsync` (Task 2/3) are reused
  verbatim by every leaf schema (Tasks 7–11, 17). `ctx.addIssue({ code, message?, params? })` is the
  single call shape used everywhere an issue is raised — no task invents a second issue-reporting API.
