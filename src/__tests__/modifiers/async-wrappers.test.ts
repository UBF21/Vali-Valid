import { describe, it, expect } from 'vitest';
import { Schema } from '../../core/schema';
import { valid, INVALID, ABORT } from '../../core/types';
import type { ParseContext } from '../../core/context';

/** A genuinely async leaf schema — `_parse()` always returns a Promise (not just a schema with
 * an async check attached), used to exercise the `result instanceof Promise` branches inside
 * default()/nullable()/nullish()/pipe()/transform() wrappers that a sync inner schema never hits. */
class AsyncNumber extends Schema<number> {
  constructor() {
    super();
    this._hasAsyncFlag = true;
  }
  _parse(input: unknown, ctx: ParseContext): any {
    return (async () => {
      if (typeof input !== 'number') {
        ctx.addIssue({ code: 'invalid_type', message: 'Expected number' });
        return INVALID;
      }
      return valid(input);
    })();
  }
}

describe('default() with a genuinely async inner schema', () => {
  it('awaits the inner Promise before substituting/validating the default', async () => {
    const s = new AsyncNumber().default(7);
    await expect(s.safeParseAsync(undefined)).resolves.toEqual({ success: true, data: 7 });
    await expect(s.safeParseAsync(5)).resolves.toEqual({ success: true, data: 5 });
  });
});

describe('nullable()/nullish() with a genuinely async inner schema', () => {
  it('nullable() awaits the inner Promise for non-null input', async () => {
    const s = new AsyncNumber().nullable();
    await expect(s.safeParseAsync(5)).resolves.toEqual({ success: true, data: 5 });
    await expect(s.safeParseAsync(null)).resolves.toEqual({ success: true, data: null });
    await expect((s.safeParseAsync('x') as Promise<any>)).resolves.toMatchObject({ success: false });
  });

  it('nullish() awaits the inner Promise for non-null/non-undefined input', async () => {
    const s = new AsyncNumber().nullish();
    await expect(s.safeParseAsync(5)).resolves.toEqual({ success: true, data: 5 });
    await expect(s.safeParseAsync(null)).resolves.toEqual({ success: true, data: null });
    await expect(s.safeParseAsync(undefined)).resolves.toEqual({ success: true, data: undefined });
    await expect((s.safeParseAsync('x') as Promise<any>)).resolves.toMatchObject({ success: false });
  });
});

describe('pipe() with a genuinely async source schema', () => {
  it('awaits the source Promise, then feeds its value into the target on success', async () => {
    class TargetNumber extends Schema<number> {
      _parse(input: unknown, ctx: ParseContext) {
        if (typeof input !== 'number' || input <= 0) {
          ctx.addIssue({ code: 'numberPositive', message: 'must be positive' });
          return INVALID;
        }
        return valid(input);
      }
    }
    const s = new AsyncNumber().pipe(new TargetNumber());
    await expect(s.safeParseAsync(5)).resolves.toEqual({ success: true, data: 5 });
  });

  it('awaits the source Promise and short-circuits on failure without calling the target', async () => {
    class TargetNumber extends Schema<number> {
      _parse(input: unknown, ctx: ParseContext) {
        return valid(input as number);
      }
    }
    const s = new AsyncNumber().pipe(new TargetNumber());
    const result = await s.safeParseAsync('not-a-number');
    expect(result.success).toBe(false);
  });
});

describe('transform() with a genuinely async inner schema', () => {
  it('awaits the inner Promise before applying the transform fn', async () => {
    const s = new AsyncNumber().transform((v) => v * 2);
    await expect(s.safeParseAsync(5)).resolves.toEqual({ success: true, data: 10 });
  });

  it('propagates inner failure without calling the transform fn', async () => {
    let called = false;
    const s = new AsyncNumber().transform((v) => { called = true; return v * 2; });
    const result = await s.safeParseAsync('nope');
    expect(result.success).toBe(false);
    expect(called).toBe(false);
  });

  it('an async transform fn resolving to ABORT reports invalid, not a value', async () => {
    const s = new AsyncNumber().transform(async (v) => (v < 0 ? ABORT : v));
    await expect(s.safeParseAsync(5)).resolves.toEqual({ success: true, data: 5 });
    const result = await s.safeParseAsync(-5);
    expect(result.success).toBe(false);
  });
});
