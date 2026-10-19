import { describe, it, expect } from 'vitest';
import { union } from '../../schemas/union';
import { string } from '../../schemas/string';
import { number } from '../../schemas/number';
import { registerValidatorAsync } from '../../registry/index';

describe('UnionSchema', () => {
  it('passes if any branch passes (first match wins)', () => {
    const S = union([string().uuid(), number().int()]);
    expect(S.safeParse(5)).toEqual({ success: true, data: 5 });
    expect(S.safeParse('123e4567-e89b-42d3-a456-426614174000').success).toBe(true);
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

  it('3-member union reports flat unionErrors (one entry per member, not nested)', () => {
    const S = union([string().uuid(), number().int(), string().minLength(10)]);
    const result = S.safeParse('nope');
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].code).toBe('union');
      expect(result.error.issues[0].unionErrors).toHaveLength(3);
    }
  });

  it('a member schema being async: safeParseAsync() throws the guard error instead of silently mishandling it', async () => {
    registerValidatorAsync('UniqueUnionMemberHandle', { asyncFn: async (v: unknown) => v !== 'taken' });
    const S = union([string().check('UniqueUnionMemberHandle'), number()]);
    expect(S._hasAsync).toBe(true);
    await expect(S.safeParseAsync('taken')).rejects.toThrow(/ParseAsync/i);
  });
});
