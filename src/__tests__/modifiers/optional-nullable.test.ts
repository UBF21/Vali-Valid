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
