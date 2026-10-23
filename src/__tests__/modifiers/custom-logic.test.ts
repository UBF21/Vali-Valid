import { describe, it, expect } from 'vitest';
import { Schema } from '../../core/schema';
import { valid, INVALID, ABORT } from '../../core/types';
import type { ParseContext } from '../../core/context';

class TestString extends Schema<string> {
  _parse(input: unknown, ctx: ParseContext) {
    if (typeof input !== 'string') {
      ctx.addIssue({ code: 'invalid_type', message: 'Expected string' });
      return INVALID;
    }
    for (const check of this._checks) {
      const ok = check.validate(input, ctx);
      if (!ok && check.code !== 'superRefine') {
        ctx.addIssue({ code: check.code, message: check.msg, params: check.params });
      }
    }
    return ctx.issues.length > 0 ? INVALID : valid(input);
  }
}

class TestNumber extends Schema<number> {
  _parse(input: unknown, ctx: ParseContext) {
    if (typeof input !== 'number') {
      ctx.addIssue({ code: 'invalid_type', message: 'Expected number' });
      return INVALID;
    }
    for (const check of this._checks) {
      if (!check.validate(input, ctx)) ctx.addIssue({ code: check.code, message: check.msg });
    }
    return ctx.issues.length > 0 ? INVALID : valid(input);
  }
  positive() { return this._check('numberPositive', (v: number) => v > 0, 'must be positive'); }
}

describe('refine/superRefine/transform/pipe', () => {
  it('refine() adds a custom boolean check', () => {
    const s = new TestString().refine((v) => v.startsWith('a'), 'must start with a');
    expect(s.safeParse('abc')).toEqual({ success: true, data: 'abc' });
    expect(s.safeParse('xyz').success).toBe(false);
  });

  it('superRefine(fn, { watches }) feeds Schema._dependsOn, refine() never does (no ctx)', () => {
    const watched = new TestString().superRefine(() => {}, { watches: ['password', 'confirmPassword'] });
    expect(watched._dependsOn).toEqual(['password', 'confirmPassword']);

    const unwatched = new TestString().superRefine(() => {});
    expect(unwatched._dependsOn).toEqual([]);

    const refined = new TestString().refine(() => true);
    expect(refined._dependsOn).toEqual([]);
  });

  it('superRefine() can push multiple issues via ctx', () => {
    const s = new TestString().superRefine((v, ctx) => {
      if (v.length < 3) ctx.addIssue({ code: 'tooShort', message: 'too short' });
      if (v !== v.toLowerCase()) ctx.addIssue({ code: 'notLower', message: 'not lowercase' });
    });
    const result = s.safeParse('AB');
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues.map((i) => i.code)).toEqual(['tooShort', 'notLower']);
  });

  it('transform() changes the output type; terminal (no further checks of old type)', () => {
    const s = new TestString().transform((v) => v.length);
    expect(s.safeParse('hello')).toEqual({ success: true, data: 5 });
  });

  it('transform() with ctx.ABORT aborts without a value', () => {
    const s = new TestString().transform((v, ctx) => {
      const n = parseInt(v, 10);
      if (Number.isNaN(n)) { ctx.addIssue({ code: 'notNumber', message: 'not a number' }); return ABORT; }
      return n;
    });
    expect(s.safeParse('abc').success).toBe(false);
    expect(s.safeParse('42')).toEqual({ success: true, data: 42 });
  });

  it('pipe() re-validates a transformed value against another schema', () => {
    const s = new TestString().transform((v) => v.length).pipe(new TestNumber().positive());
    expect(s.safeParse('hello')).toEqual({ success: true, data: 5 });
    expect(s.safeParse('').success).toBe(false); // length 0, fails positive()
  });

  it('transform() with an async fn on an otherwise-sync schema: safeParse() throws a clear guard error instead of silently returning undefined (regression)', () => {
    const s = new TestString().transform(async (v) => v.length);
    // Static `_hasAsync` can't see the async fn until it's actually called — the schema.ts-level
    // Promise safety net is what has to catch this, not the static flag.
    expect(s._hasAsync).toBe(false);
    expect(() => s.safeParse('hello')).toThrow(/ParseAsync/i);
    expect(() => s.parse('hello')).toThrow(/ParseAsync/i);
  });

  it('transform() with an async fn: parseAsync() resolves correctly', async () => {
    const s = new TestString().transform(async (v) => v.length);
    await expect(s.parseAsync('hello')).resolves.toBe(5);
  });

  // post-ship audit fix 2 — a conditionally-async transform fn permanently poisoned the schema
  // INSTANCE: `_applyTransform` set `this._hasAsyncFlag = true` on the first call that happened
  // to hit the async branch, so every later sync `.parse()` call threw even for inputs that never
  // touch the async branch.
  it('transform() with a conditionally-async fn does not permanently poison the instance after one async call', () => {
    const s = new TestString().transform((v) => (v === 'go-async' ? Promise.resolve(v.toUpperCase()) : v.toUpperCase()));
    expect(s.parse('hello')).toBe('HELLO');
    expect(() => s.parse('go-async')).toThrow(/ParseAsync/i); // this call IS async — correct to throw
    expect(s.parse('world')).toBe('WORLD'); // must NOT be poisoned by the previous async call
  });
});
