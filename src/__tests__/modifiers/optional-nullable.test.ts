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

  // post-ship audit fix 2 — .refine()/.superRefine() chained after optional()/nullable()/nullish()
  // were silent no-ops: _parse() delegated straight to the inner schema (or a passthrough `valid()`)
  // without ever consulting `this._checks`.
  it('optional().refine() still runs the refine check on defined values', () => {
    const s = new TestString().optional().refine((v) => v !== 'bad', 'nope');
    expect(s.safeParse('bad').success).toBe(false);
    expect(s.safeParse('good')).toEqual({ success: true, data: 'good' });
  });

  it('optional().refine() runs the refine check against undefined too', () => {
    const s = new TestString().optional().refine((v) => v === undefined || v.length > 1, 'too short');
    expect(s.safeParse(undefined)).toEqual({ success: true, data: undefined });
    expect(s.safeParse('x').success).toBe(false);
  });

  it('nullable().refine() still runs the refine check, including on the null short-circuit', () => {
    const s = new TestString().nullable().refine((v) => v === null || v !== 'bad', 'nope');
    expect(s.safeParse(null)).toEqual({ success: true, data: null });
    expect(s.safeParse('bad').success).toBe(false);
    expect(s.safeParse('good')).toEqual({ success: true, data: 'good' });
  });

  it('nullish().refine() still runs the refine check, including on the null/undefined short-circuit', () => {
    const s = new TestString().nullish().refine((v) => v == null || v !== 'bad', 'nope');
    expect(s.safeParse(null)).toEqual({ success: true, data: null });
    expect(s.safeParse(undefined)).toEqual({ success: true, data: undefined });
    expect(s.safeParse('bad').success).toBe(false);
  });
});
