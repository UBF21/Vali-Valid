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

// Same "silent-corruption guard" pattern already proven in collections.test.ts for
// tuple/record/set/map/object: a sync-declared container `_parse()` that calls a member's
// `_parse()` synchronously must detect when that member actually returned a Promise (because
// its own `.check()` is async) and throw a clear guard error — `.safeParse()` never even reaches
// this check (it throws earlier on `_hasAsync`), so `.safeParseAsync()` is the only entry point
// that exercises it.
describe('ArraySchema — async item propagation guard', () => {
  it('throws the guard error via safeParseAsync() when an item schema is async', async () => {
    registerValidatorAsync('AsyncGapArrayItem', { asyncFn: async (v: unknown) => v !== 'taken' });
    const S = array(string().check('AsyncGapArrayItem'));
    expect(S._hasAsync).toBe(true);
    await expect(S.safeParseAsync(['free'])).rejects.toThrow(/ParseAsync/i);
  });
});

describe('TupleSchema — async rest-item propagation guard', () => {
  it('throws the guard error via safeParseAsync() when the rest schema is async', async () => {
    registerValidatorAsync('AsyncGapTupleRest', { asyncFn: async (v: unknown) => (v as number) > 0 });
    const S = tuple([string()], number().check('AsyncGapTupleRest'));
    expect(S._hasAsync).toBe(true);
    await expect(S.safeParseAsync(['x', 1, 2])).rejects.toThrow(/ParseAsync/i);
  });
});

describe('IntersectionSchema — async member propagation guard', () => {
  it('throws the guard error via safeParseAsync() when either member is async', async () => {
    registerValidatorAsync('AsyncGapIntersection', { asyncFn: async (v: unknown) => true });
    const a = object({ name: string() });
    const b = object({ age: number() }).check('AsyncGapIntersection');
    const S = intersection(a, b);
    expect(S._hasAsync).toBe(true);
    await expect(S.safeParseAsync({ name: 'Ana', age: 1 })).rejects.toThrow(/ParseAsync/i);
  });
});

describe('LazySchema — async resolved-schema propagation guard', () => {
  it('throws the guard error via safeParseAsync() when the resolved schema is async', async () => {
    registerValidatorAsync('AsyncGapLazy', { asyncFn: async (v: unknown) => v !== 'taken' });
    const S = lazy<any>(() => string().check('AsyncGapLazy'));
    await expect(S.safeParseAsync('free')).rejects.toThrow(/ParseAsync/i);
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
