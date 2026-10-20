import { describe, it, expect } from 'vitest';
import { Schema } from '../../core/schema';
import { valid, INVALID } from '../../core/types';
import type { ParseContext } from '../../core/context';
import { coerce } from '../../coerce/index';
import { number } from '../../schemas/number';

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

  it('default() propagates failure when the substituted default itself fails the inner schema', () => {
    // The default value is deliberately the wrong type for TestNumber — unlike catch(), default()
    // validates the substituted value through the inner schema's own checks.
    const s = new TestNumber().default('not-a-number' as unknown as number);
    expect(s.safeParse(undefined).success).toBe(false);
    expect(s.safeParse(5)).toEqual({ success: true, data: 5 });
  });

  // round-7 stress test (bug #12, same silent-failure shape as bug #11's `when()` `is`): a
  // `.default()` factory may itself be `async` — a reasonable thing to write (e.g. resolving the
  // default from a cache/config lookup), exactly like `.catch()`'s fallback factory already
  // handles. Prior to the fix, `default.ts` never checked whether `defaultValue` was an async
  // function: `(this.defaultValue as () => S['_output'])()` was called and its return value (an
  // unresolved `Promise`, not the value it resolves to) was handed straight into `inner._parse()`
  // as-is, AND `_hasAsyncFlag` never accounted for the factory itself being async (only
  // `inner._hasAsync`), so `.safeParse()` (the fully-sync path) didn't even throw its "use
  // safeParseAsync()" guard. Against `coerce.string()` (which coerces via `String(input)` and
  // never fails at the coercion step), the Promise instance silently coerces to the literal
  // string `"[object Promise]"` and VALIDATES SUCCESSFULLY — no thrown error at all, a
  // plausible-looking but completely wrong value, the exact silent-failure shape as bug #11.
  it('default() awaits an async factory instead of handing inner._parse() a raw Promise', () => {
    const s = coerce.string().default((async () => 'resolved-default') as unknown as () => string);
    // Must be flagged async so the sync path refuses instead of silently mis-validating.
    expect((s as unknown as { _hasAsync: boolean })._hasAsync).toBe(true);
    expect(() => s.safeParse(undefined)).toThrow(/use safeParseAsync/);
  });

  it('default() async factory resolves to the real default value under safeParseAsync()/parseAsync()', async () => {
    const s = coerce.string().default((async () => 'resolved-default') as unknown as () => string);
    await expect(s.safeParseAsync(undefined)).resolves.toEqual({ success: true, data: 'resolved-default' });
    await expect(s.parseAsync('explicit')).resolves.toBe('explicit');
  });

  it('catch() accepts a fallback factory function, called lazily', () => {
    let calls = 0;
    const s = new TestNumber().catch(() => { calls++; return 8; });
    expect(s.safeParse('nope')).toEqual({ success: true, data: 8 });
    expect(s.safeParse(5)).toEqual({ success: true, data: 5 });
    expect(calls).toBe(1); // only invoked when the inner parse actually failed
  });

  it('catch() uses the fallback when the inner schema succeeds structurally but a superRefine-style check still reports an issue', () => {
    // Exercises catch()'s `subCtx.issues.length > 0` branch: the inner schema's own `_parse()`
    // can report a 'valid' status while still having pushed an issue (e.g. via a transform fn
    // that calls ctx.addIssue directly without returning ABORT) — catch() must still fall back.
    const inner = new TestNumber().transform((v, ctx) => {
      ctx.addIssue({ code: 'tooBig', message: 'too big' });
      return v; // NOT the ABORT sentinel — the transform itself "succeeds"
    });
    const s = inner.catch(-1);
    expect(s.safeParse(5)).toEqual({ success: true, data: -1 });
  });

  // round-11 stress test: catch()'s own doc says "if parsing input fails for ANY reason, fallback
  // is substituted" — round 2 already fixed this for an inner schema that REJECTS (async throw),
  // but the plain SYNCHRONOUS throw case (e.g. a sync `.refine(fn)` whose `fn` throws instead of
  // returning `false`) was never wrapped in a try/catch at all, so it escaped uncaught instead of
  // falling back — contradicting the documented contract.
  it('catch() substitutes the fallback when the inner schema throws synchronously (not just returns invalid)', () => {
    const inner = number().refine(() => { throw new Error('boom-sync'); });
    const s = inner.catch(-1);
    expect(s.safeParse(5)).toEqual({ success: true, data: -1 });
    expect(() => s.safeParse(5)).not.toThrow();
  });

  it('catch(x).refine() still runs against the fallback substituted after a synchronous inner throw', () => {
    const inner = number().refine(() => { throw new Error('boom-sync'); });
    const s = inner.catch(-1).refine((v) => v >= 0, 'must be non-negative');
    expect(s.safeParse(5).success).toBe(false); // fallback -1 fails the outer refine
  });
});
