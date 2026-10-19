import { describe, it, expect } from 'vitest';
import { array } from '../../schemas/array';
import { tuple } from '../../schemas/tuple';
import { object } from '../../schemas/object';
import { string } from '../../schemas/string';
import { number } from '../../schemas/number';
import { literal } from '../../schemas/literal';
import { discriminatedUnion } from '../../schemas/discriminated-union';
import { intersection } from '../../core/schema';
import { lazy } from '../../schemas/lazy';
import { registerValidatorAsync } from '../../registry/index';

// Phase A fix: ArraySchema and TupleSchema now correctly AWAIT a Promise-returning member via
// `.safeParseAsync()`/`.parseAsync()` instead of throwing the guard error — that guard only
// remains for the true sync entry points (`.parse()`/`.safeParse()`), which already short-circuit
// on `_hasAsync` before `_parse()` is ever reached. See src/__tests__/schemas/
// nested-async-containers.test.ts for the full coverage of this fix across all 6 container
// schemas; these two blocks are updated in place (not left asserting the old buggy behavior)
// since they exist specifically to pin down this exact code path.
describe('ArraySchema — async item propagation', () => {
  it('safeParseAsync() awaits an async item schema correctly', async () => {
    registerValidatorAsync('AsyncGapArrayItem', { asyncFn: async (v: unknown) => v !== 'taken' });
    const S = array(string().check('AsyncGapArrayItem'));
    expect(S._hasAsync).toBe(true);
    expect(() => S.safeParse(['free'])).toThrow(/ParseAsync/i);
    await expect(S.safeParseAsync(['free'])).resolves.toEqual({ success: true, data: ['free'] });
    const result = await S.safeParseAsync(['taken']);
    expect(result.success).toBe(false);
  });
});

describe('TupleSchema — async rest-item propagation', () => {
  it('safeParseAsync() awaits an async rest schema correctly', async () => {
    registerValidatorAsync('AsyncGapTupleRest', { asyncFn: async (v: unknown) => (v as number) > 0 });
    const S = tuple([string()], number().check('AsyncGapTupleRest'));
    expect(S._hasAsync).toBe(true);
    expect(() => S.safeParse(['x', 1, 2])).toThrow(/ParseAsync/i);
    await expect(S.safeParseAsync(['x', 1, 2])).resolves.toEqual({ success: true, data: ['x', 1, 2] });
    const result = await S.safeParseAsync(['x', -1, 2]);
    expect(result.success).toBe(false);
  });
});

// Phase B fix: IntersectionSchema and LazySchema now correctly AWAIT a Promise-returning
// member/resolved-schema via `.safeParseAsync()`/`.parseAsync()` instead of throwing the guard
// error — same treatment as Phase A gave array/tuple above. The guard only remains for the true
// sync entry points (`.parse()`/`.safeParse()`), which already short-circuit on `_hasAsync` before
// `_parse()` is ever reached. Updated in place (not left asserting the old buggy behavior) since
// these blocks exist specifically to pin down this exact code path.
describe('IntersectionSchema — async member propagation', () => {
  it('safeParseAsync() awaits an async member correctly', async () => {
    registerValidatorAsync('AsyncGapIntersection', { asyncFn: async (v: unknown) => true });
    const a = object({ name: string() });
    const b = object({ age: number() }).check('AsyncGapIntersection');
    const S = intersection(a, b);
    expect(S._hasAsync).toBe(true);
    expect(() => S.safeParse({ name: 'Ana', age: 1 })).toThrow(/ParseAsync/i);
    await expect(S.safeParseAsync({ name: 'Ana', age: 1 })).resolves.toEqual({
      success: true,
      data: { name: 'Ana', age: 1 },
    });
  });

  it('safeParseAsync() resolves {success: false} when the async member check fails', async () => {
    registerValidatorAsync('AsyncGapIntersectionFail', { asyncFn: async () => false });
    const a = object({ name: string() });
    const b = object({ age: number() }).check('AsyncGapIntersectionFail');
    const S = intersection(a, b);
    const result = await S.safeParseAsync({ name: 'Ana', age: 1 });
    expect(result.success).toBe(false);
  });
});

describe('LazySchema — async resolved-schema propagation', () => {
  it('safeParseAsync() awaits the resolved async schema correctly', async () => {
    registerValidatorAsync('AsyncGapLazy', { asyncFn: async (v: unknown) => v !== 'taken' });
    const S = lazy<any>(() => string().check('AsyncGapLazy'));
    expect(() => S.safeParse('free')).toThrow(/ParseAsync/i);
    await expect(S.safeParseAsync('free')).resolves.toEqual({ success: true, data: 'free' });
    const result = await S.safeParseAsync('taken');
    expect(result.success).toBe(false);
  });
});

describe('DiscriminatedUnionSchema — async variant propagation', () => {
  // Unlike the other containers above, a matched variant's own `_parse()` returning a Promise is
  // actually AWAITED here (not just guard-thrown) — see discriminated-union.ts's `result.then(...)`
  // branch — so both a passing and a failing async check resolve correctly via safeParseAsync().
  registerValidatorAsync('AsyncGapDiscriminatedUnionPass', { asyncFn: async (v: unknown) => (v as { flag: string }).flag === 'anything' });

  it('resolves successfully when the matched variant´s async check passes', async () => {
    const variant = object({ type: literal('a'), flag: string() }).check('AsyncGapDiscriminatedUnionPass');
    const S = discriminatedUnion('type', [variant]);
    const result = await S.safeParseAsync({ type: 'a', flag: 'anything' });
    expect(result.success).toBe(true);
  });

  it('resolves to a failure when the matched variant´s async check fails', async () => {
    registerValidatorAsync('AsyncGapDiscriminatedUnionFail', { asyncFn: async () => false });
    const variant = object({ type: literal('a'), flag: string() }).check('AsyncGapDiscriminatedUnionFail');
    const S = discriminatedUnion('type', [variant]);
    const result = await S.safeParseAsync({ type: 'a', flag: 'anything' });
    expect(result.success).toBe(false);
  });
});
