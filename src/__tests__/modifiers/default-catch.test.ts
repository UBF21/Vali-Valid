import { describe, it, expect } from 'vitest';
import { Schema } from '../../core/schema';
import { valid, INVALID } from '../../core/types';
import type { ParseContext } from '../../core/context';

class TestNumber extends Schema<number> {
  _parse(input: unknown, ctx: ParseContext) {
    if (typeof input !== 'number') {
      ctx.addIssue({ code: 'invalid_type', message: 'Expected number' });
      return INVALID;
    }
    return valid(input);
  }
}

describe('default()/catch() wrappers', () => {
  it('default() substitutes the value only when input is undefined', () => {
    const s = new TestNumber().default(7);
    expect(s.safeParse(undefined)).toEqual({ success: true, data: 7 });
    expect(s.safeParse(5)).toEqual({ success: true, data: 5 });
  });

  it('default() accepts a factory function, called lazily', () => {
    let calls = 0;
    const s = new TestNumber().default(() => { calls++; return 9; });
    expect(s.safeParse(undefined)).toEqual({ success: true, data: 9 });
    expect(s.safeParse(1)).toEqual({ success: true, data: 1 });
    expect(calls).toBe(1); // only invoked when input was actually undefined
  });

  it('catch() substitutes the fallback when the inner parse fails', () => {
    const s = new TestNumber().catch(0);
    expect(s.safeParse('nope')).toEqual({ success: true, data: 0 });
    expect(s.safeParse(5)).toEqual({ success: true, data: 5 });
  });

  // post-ship audit fix 2 — .refine() chained after default()/catch() was a silent no-op: _parse()
  // delegated straight to the inner schema's result without ever consulting `this._checks`.
  it('default(x).refine() runs against the substituted default value, not just real input', () => {
    const s = new TestNumber().default(-1).refine((v) => v >= 0, 'must be non-negative');
    expect(s.safeParse(undefined).success).toBe(false); // default -1 fails the refine
    expect(s.safeParse(5)).toEqual({ success: true, data: 5 });
  });

  it('default(x).refine() still runs against a real passed-through value', () => {
    const s = new TestNumber().default(7).refine((v) => v !== 3, 'nope');
    expect(s.safeParse(3).success).toBe(false);
    expect(s.safeParse(undefined)).toEqual({ success: true, data: 7 });
  });

  it('catch(x).refine() runs against the substituted fallback value, not just real input', () => {
    const s = new TestNumber().catch(-1).refine((v) => v >= 0, 'must be non-negative');
    expect(s.safeParse('nope').success).toBe(false); // fallback -1 fails the refine
    expect(s.safeParse(5)).toEqual({ success: true, data: 5 });
  });

  it('catch(x).refine() still runs against a real passed-through value', () => {
    const s = new TestNumber().catch(0).refine((v) => v !== 3, 'nope');
    expect(s.safeParse(3).success).toBe(false);
    expect(s.safeParse('nope')).toEqual({ success: true, data: 0 });
  });
});
