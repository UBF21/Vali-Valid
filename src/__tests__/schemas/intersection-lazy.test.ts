import { describe, it, expect } from 'vitest';
import { intersection } from '../../schemas/intersection';
import { lazy } from '../../schemas/lazy';
import { object } from '../../schemas/object';
import { string } from '../../schemas/string';
import { array } from '../../schemas/array';
import { Schema } from '../../core/schema';
import type { ParseContext } from '../../core/context';
import { valid, INVALID } from '../../core/types';
import type { ParseResult } from '../../core/types';
import { registerValidatorAsync } from '../../registry/index';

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

  it('an `a` member being async: safeParseAsync() awaits it and resolves {success: true} when both pass', async () => {
    registerValidatorAsync('IntersectionAsyncOk', { asyncFn: async (v: unknown) => typeof v === 'object' });
    const A = object({ id: string() }).check('IntersectionAsyncOk');
    const B = object({ name: string() });
    const S = intersection(A, B);
    expect(S._hasAsync).toBe(true);
    const result = await S.safeParseAsync({ id: 'x', name: 'y' });
    expect(result).toEqual({ success: true, data: { id: 'x', name: 'y' } });
  });

  it('an `a` member being async and failing: safeParseAsync() resolves {success: false} (does not throw)', async () => {
    registerValidatorAsync('IntersectionAsyncFail', { asyncFn: async () => false });
    const A = object({ id: string() }).check('IntersectionAsyncFail');
    const B = object({ name: string() });
    const S = intersection(A, B);
    const result = await S.safeParseAsync({ id: 'x', name: 'y' });
    expect(result.success).toBe(false);
  });

  it('TRUE sync entry points still throw the original _hasAsync guard error for an async `a`/`b` member', () => {
    registerValidatorAsync('IntersectionAsyncGuard', { asyncFn: async () => true });
    const A = object({ id: string() }).check('IntersectionAsyncGuard');
    const B = object({ name: string() });
    const S = intersection(A, B);
    expect(() => S.parse({ id: 'x', name: 'y' })).toThrow(/parseAsync/i);
    expect(() => S.safeParse({ id: 'x', name: 'y' })).toThrow(/safeParseAsync/i);
  });

  // Instrumented pair proving `b` is never invoked before `a`'s async work has fully settled:
  // `a` bumps `counter` once when it STARTS and again when it FINISHES (so a mid-flight read
  // sees 1, a settled read sees 2); `b` is sync and asserts the counter is already 2 the moment
  // it runs — if intersection ever called `b._parse()` before awaiting `a`, `b` would observe 1
  // and fail, not 2.
  class AsyncCounterSchema extends Schema<{ tag: string }> {
    constructor(private counter: { value: number }) {
      super();
      this._hasAsyncFlag = true;
    }
    _parse(): ParseResult<{ tag: string }> {
      this.counter.value++; // started
      return Promise.resolve().then(() => {
        this.counter.value++; // finished
        return valid({ tag: 'a' });
      }) as unknown as ParseResult<{ tag: string }>;
    }
  }
  class AssertCounterSettledSchema extends Schema<{ tag: string }> {
    constructor(private counter: { value: number }) {
      super();
    }
    _parse(_input: unknown, ctx: ParseContext): ParseResult<{ tag: string }> {
      if (this.counter.value !== 2) {
        ctx.addIssue({ code: 'refine', message: `b ran before a settled (counter=${this.counter.value})` });
        return INVALID;
      }
      return valid({ tag: 'b' });
    }
  }

  it('`b` is only invoked AFTER `a`\'s async work settles (counter proves no overlap)', async () => {
    const counter = { value: 0 };
    const S = intersection(new AsyncCounterSchema(counter), new AssertCounterSettledSchema(counter));
    const result = await S.safeParseAsync({});
    expect(result).toEqual({ success: true, data: { tag: 'b' } });
    expect(counter.value).toBe(2);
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

  it('a lazily-resolved schema being async: safeParseAsync() awaits it and resolves {success: true} when it passes', async () => {
    registerValidatorAsync('LazyAsyncOk', { asyncFn: async (v: unknown) => typeof v === 'string' });
    type Wrapped = { value: string };
    const Inner = object({ value: string().check('LazyAsyncOk') });
    const WrappedSchema: Schema<Wrapped> = lazy(() => Inner) as any;
    expect(WrappedSchema._hasAsync).toBe(false); // _hasAsyncFlag only set once the getter has run once
    const result = await WrappedSchema.safeParseAsync({ value: 'ok' });
    expect(result).toEqual({ success: true, data: { value: 'ok' } });
  });

  it('a lazily-resolved schema being async and failing: safeParseAsync() resolves {success: false} (does not throw)', async () => {
    registerValidatorAsync('LazyAsyncFail', { asyncFn: async () => false });
    const Inner = object({ value: string().check('LazyAsyncFail') });
    const WrappedSchema = lazy(() => Inner);
    const result = await WrappedSchema.safeParseAsync({ value: 'nope' });
    expect(result.success).toBe(false);
  });

  it('rethrows synchronously (after restoring depth) if the resolved schema throws synchronously', () => {
    class ThrowingSchema extends Schema<unknown> {
      _parse(): ParseResult<unknown> {
        throw new Error('boom');
      }
    }
    const S = lazy(() => new ThrowingSchema());
    expect(() => S.safeParse({})).toThrow('boom');
    // depth was restored by the catch/rethrow path, not left incremented — a second call on the
    // same schema instance must behave identically, not trip a stale depth count.
    expect(() => S.safeParse({})).toThrow('boom');
  });

  it('rejects (after restoring depth) if the resolved async schema rejects', async () => {
    registerValidatorAsync('LazyAsyncRejects', { asyncFn: async () => { throw new Error('async boom'); } });
    const Inner = object({ value: string().check('LazyAsyncRejects') });
    const S = lazy(() => Inner);
    await expect(S.safeParseAsync({ value: 'x' })).rejects.toThrow('async boom');
  });

  it('MAX_PARSE_DEPTH is still enforced across an async-recursive lazy schema — fails cleanly instead of hanging or mis-counting depth', async () => {
    registerValidatorAsync('AlwaysOkNode', { asyncFn: async () => true });
    type Node = { child?: Node };
    // Every level's `NodeSchema` has its OWN async check, so every `lazy()` call in the recursion
    // resolves its inner `_parse()` to a Promise — exercising the new `.finally()`-timing-sensitive
    // depth bookkeeping at every level, not just once.
    const NodeSchema: Schema<Node> = object({
      child: lazy(() => NodeSchema).optional(),
    }).check('AlwaysOkNode') as any;

    function buildNested(depth: number): unknown {
      let node: unknown = {};
      for (let i = 0; i < depth; i++) node = { child: node };
      return node;
    }

    const deepInput = buildNested(1050); // comfortably past MAX_PARSE_DEPTH (1000)
    const result = await NodeSchema.safeParseAsync(deepInput);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((i) => i.code === 'max_depth_exceeded')).toBe(true);
    }
  });
});
