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
