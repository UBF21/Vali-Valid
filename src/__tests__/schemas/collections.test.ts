import { describe, it, expect } from 'vitest';
import { array } from '../../schemas/array';
import { tuple } from '../../schemas/tuple';
import { record } from '../../schemas/record';
import { setSchema } from '../../schemas/set';
import { mapSchema } from '../../schemas/map';
import { string } from '../../schemas/string';
import { number } from '../../schemas/number';
import { registerValidatorAsync } from '../../registry/index';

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
    expect(array(number()).arrayUnique().safeParse([1, 2])).toEqual({ success: true, data: [1, 2] });
  });

  it('rejects non-arrays', () => {
    expect(array(string()).safeParse('nope').success).toBe(false);
  });

  it('criteriaMode "firstError" stops scanning items after the first failure', () => {
    const S = array(string().minLength(2));
    const result = S.safeParse(['ok', 'x', 'y'], { criteriaMode: 'firstError' });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues).toHaveLength(1);
      expect(result.error.issues[0].path).toEqual([1]);
    }
  });

  describe('Zod-familiarity aliases', () => {
    it('min() is identical to arrayMinLength() for a passing and a failing case', () => {
      expect(array(number()).min(2).safeParse([1, 2])).toEqual(array(number()).arrayMinLength(2).safeParse([1, 2]));
      const alias = array(number()).min(2).safeParse([1]);
      const canonical = array(number()).arrayMinLength(2).safeParse([1]);
      expect(alias.success).toBe(false);
      expect(alias).toEqual(canonical);
    });

    it('max() is identical to arrayMaxLength() for a passing and a failing case', () => {
      expect(array(number()).max(2).safeParse([1])).toEqual(array(number()).arrayMaxLength(2).safeParse([1]));
      const alias = array(number()).max(2).safeParse([1, 2, 3]);
      const canonical = array(number()).arrayMaxLength(2).safeParse([1, 2, 3]);
      expect(alias.success).toBe(false);
      expect(alias).toEqual(canonical);
    });

    it('length() is identical to arrayExactLength() for a passing and a failing case', () => {
      expect(array(number()).length(2).safeParse([1, 2])).toEqual(array(number()).arrayExactLength(2).safeParse([1, 2]));
      const alias = array(number()).length(2).safeParse([1]);
      const canonical = array(number()).arrayExactLength(2).safeParse([1]);
      expect(alias.success).toBe(false);
      expect(alias).toEqual(canonical);
    });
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

  it('setSchema() rejects when any item fails the item schema', () => {
    const S = setSchema(number());
    expect(S.safeParse(new Set([1, 'bad' as unknown as number])).success).toBe(false);
  });

  it('mapSchema() validates a Map of key/value', () => {
    const S = mapSchema(string(), number());
    const input = new Map([['a', 1]]);
    expect(S.safeParse(input)).toEqual({ success: true, data: input });
  });

  it('mapSchema() rejects when a value fails the value schema', () => {
    const S = mapSchema(string(), number());
    expect(S.safeParse(new Map([['a', 'not-a-number' as unknown as number]])).success).toBe(false);
  });

  it('mapSchema() rejects when a key fails the key schema', () => {
    const S = mapSchema(number(), string());
    expect(S.safeParse(new Map([['not-a-number' as unknown as number, 'x']])).success).toBe(false);
  });
});

describe('tuple/record/set/map — async child propagation (regression for silent data corruption)', () => {
  registerValidatorAsync('UniqueHandleCollections', { asyncFn: async (v) => v !== 'taken' });

  // Nested async children inside a container (tuple/record/set/map/object/array) aren't
  // actually awaited anywhere in this engine — same limitation as array.ts/object.ts. The
  // correctness bug being fixed here is that, pre-fix, this silently reported SUCCESS with
  // corrupted/undefined data instead of failing loudly. Post-fix every sync/async parse entry
  // point throws the same clear guard error — never silent corruption.
  it('TupleSchema: marks itself async when an item schema is async; every parse entry point throws the guard error instead of silently succeeding', async () => {
    const S = tuple([string().check('UniqueHandleCollections'), number()]);
    expect(S._hasAsync).toBe(true);
    expect(() => S.safeParse(['taken', 1])).toThrow(/ParseAsync/i);
    await expect(S.safeParseAsync(['free', 1])).rejects.toThrow(/ParseAsync/i);
  });

  it('RecordSchema: marks itself async when the value schema is async; every parse entry point throws the guard error', async () => {
    const S = record(string(), string().check('UniqueHandleCollections'));
    expect(S._hasAsync).toBe(true);
    expect(() => S.safeParse({ a: 'taken' })).toThrow(/ParseAsync/i);
    await expect(S.safeParseAsync({ a: 'free' })).rejects.toThrow(/ParseAsync/i);
  });

  it('SetSchema: marks itself async when the item schema is async; every parse entry point throws the guard error', async () => {
    const S = setSchema(string().check('UniqueHandleCollections'));
    expect(S._hasAsync).toBe(true);
    expect(() => S.safeParse(new Set(['taken']))).toThrow(/ParseAsync/i);
    await expect(S.safeParseAsync(new Set(['free']))).rejects.toThrow(/ParseAsync/i);
  });

  it('MapSchema: marks itself async when the value schema is async; every parse entry point throws the guard error', async () => {
    const S = mapSchema(string(), string().check('UniqueHandleCollections'));
    expect(S._hasAsync).toBe(true);
    expect(() => S.safeParse(new Map([['a', 'taken']]))).toThrow(/ParseAsync/i);
    await expect(S.safeParseAsync(new Map([['a', 'free']]))).rejects.toThrow(/ParseAsync/i);
  });
});

describe('RecordSchema — prototype-key injection guard (security)', () => {
  it('drops a __proto__ key instead of polluting the returned object prototype', () => {
    const S = record(string(), number());
    const payload = JSON.parse('{"__proto__":{"polluted":1},"a":1}');
    const result = S.safeParse(payload);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(Object.getPrototypeOf(result.data)).toBe(Object.prototype);
      expect((result.data as any).polluted).toBeUndefined();
      expect(result.data).toEqual({ a: 1 });
    }
  });

  it('drops constructor/prototype keys the same way', () => {
    const S = record(string(), number());
    const payload = { constructor: 1, prototype: 1, a: 2 } as Record<string, number>;
    const result = S.safeParse(payload);
    expect(result.success).toBe(true);
    if (result.success) expect(result.data).toEqual({ a: 2 });
  });
});
