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
