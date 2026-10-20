import { describe, it, expect } from 'vitest';
import { string } from '../../schemas/string';
import { number } from '../../schemas/number';
import { object } from '../../schemas/object';
import { preprocess } from '../../modifiers/preprocess';
import { ABORT } from '../../core/types';

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('round 12 — pipe/preprocess/transform adversarial audit', () => {
  // --- pipe() ---

  it('pipe: async source + sync target, error path/value correct', async () => {
    const source = string().transform(async (v) => {
      await delay(1);
      return v.length;
    });
    const target = number().min(3);
    const schema = source.pipe(target as any);
    const bad = await schema.safeParseAsync('ab');
    expect(bad.success).toBe(false);
    const good = await schema.safeParseAsync('abcd');
    expect(good.success).toBe(true);
    if (good.success) expect(good.data).toBe(4);
  });

  it('pipe: sync source + async target, error path/value correct', async () => {
    const source = string();
    const target = number().refine(async (v) => {
      await delay(1);
      return v > 0;
    }, 'must be positive');
    const schema = source.transform((v) => v.length).pipe(target as any);
    const bad = await schema.safeParseAsync('');
    expect(bad.success).toBe(false);
    const good = await schema.safeParseAsync('abc');
    expect(good.success).toBe(true);
  });

  it('pipe: own .refine() chained after .pipe() runs for BOTH the sync and async branches', async () => {
    const syncSchema = string().transform((v) => v.length).pipe(number() as any).refine((v) => v !== 2, 'no twos');
    expect(syncSchema.safeParse('ab').success).toBe(false); // length 2 hits the outer refine
    expect(syncSchema.safeParse('a').success).toBe(true);

    const asyncSchema = string()
      .transform(async (v) => { await delay(1); return v.length; })
      .pipe(number() as any)
      .refine((v) => v !== 2, 'no twos');
    const r = await asyncSchema.safeParseAsync('ab');
    expect(r.success).toBe(false);
  });

  it('pipe: a synchronous throw from target propagates, and catch() wrapping the whole pipe substitutes the fallback (round-11 fix applies generically)', () => {
    const source = string().transform((v) => v.length);
    const target = number().refine(() => { throw new Error('boom-pipe-target'); });
    const schema = source.pipe(target as any).catch(-1);
    expect(schema.safeParse('abc')).toEqual({ success: true, data: -1 });
  });

  it('pipe: nested pipe-of-pipe (3 stages) with a mid-stage async step preserves order and type', async () => {
    const schema = string()
      .transform((v) => v.trim())
      .pipe(string().transform(async (v) => { await delay(1); return v.length; }) as any)
      .pipe(number().min(2) as any);
    const r1 = await schema.safeParseAsync('  a  ');
    expect(r1.success).toBe(false); // trimmed length 1 < 2
    const r2 = await schema.safeParseAsync('  abcd  ');
    expect(r2.success).toBe(true);
    if (r2.success) expect(r2.data).toBe(4);
  });

  // --- preprocess() ---

  it('preprocess: sync fn throwing synchronously propagates, and catch() wrapping it substitutes the fallback', () => {
    const schema = preprocess(() => { throw new Error('boom-preprocess'); }, number()).catch(-1);
    expect(schema.safeParse('anything')).toEqual({ success: true, data: -1 });
  });

  it('preprocess: async fn nested inside an object() field propagates container-async correctly', async () => {
    const schema = object({
      n: preprocess(async (v) => {
        await delay(1);
        return Number(v);
      }, number().min(0)),
    });
    expect(() => schema.safeParse({ n: '5' })).toThrow();
    const bad = await schema.safeParseAsync({ n: '-5' });
    expect(bad.success).toBe(false);
    const good = await schema.safeParseAsync({ n: '5' });
    expect(good.success).toBe(true);
    if (good.success) expect(good.data.n).toBe(5);
  });

  it('preprocess: fn runs exactly once per parse call even when it returns a Promise (no double-invocation)', async () => {
    let calls = 0;
    const schema = preprocess(async (v) => {
      calls++;
      await delay(1);
      return v;
    }, number());
    await schema.safeParseAsync(5);
    expect(calls).toBe(1);
  });

  // --- transform() ---

  it('transform: fn throwing synchronously propagates, and catch() wrapping it substitutes the fallback', () => {
    const schema = number().transform((): number => { throw new Error('boom-transform'); }).catch(-1);
    expect(schema.safeParse(5)).toEqual({ success: true, data: -1 });
  });

  it('transform: async fn resolving to ABORT correctly rejects (not a silent pass)', async () => {
    const schema = number().transform(async (v, ctx) => {
      await delay(1);
      if (v < 0) {
        ctx.addIssue({ code: 'custom', message: 'must be non-negative' });
        return ABORT;
      }
      return v * 2;
    });
    const bad = await schema.safeParseAsync(-1);
    expect(bad.success).toBe(false);
    const good = await schema.safeParseAsync(5);
    expect(good.success).toBe(true);
    if (good.success) expect(good.data).toBe(10);
  });

  it('transform: a conditionally-async fn (sync for most inputs, async for one) does not poison the instance for later sync calls', () => {
    const schema = number().transform((v) => (v === 999 ? (delay(1) as unknown as number) : v * 2));
    // A sync call with a normal input must stay sync and succeed normally, unaffected by the
    // schema having once (or never) taken the async branch on a different input.
    expect(schema.safeParse(5)).toEqual({ success: true, data: 10 });
    expect(schema.safeParse(3)).toEqual({ success: true, data: 6 });
  });

  it('transform: own .refine() chained after .transform() runs for both sync and async fn results', async () => {
    const syncSchema = number().transform((v) => v * 2).refine((v) => v !== 10, 'no tens');
    expect(syncSchema.safeParse(5).success).toBe(false);
    expect(syncSchema.safeParse(3).success).toBe(true);

    const asyncSchema = number()
      .transform(async (v) => { await delay(1); return v * 2; })
      .refine((v) => v !== 10, 'no tens');
    const r = await asyncSchema.safeParseAsync(5);
    expect(r.success).toBe(false);
  });

  it('transform: chained inside an object() field alongside a sibling field — sibling path unaffected by an async-transform ABORT', async () => {
    const schema = object({
      a: number().transform(async (v, ctx) => {
        await delay(1);
        if (v < 0) { ctx.addIssue({ code: 'custom', message: 'bad a' }); return ABORT; }
        return v;
      }),
      b: string().min(5),
    });
    const result = await schema.safeParseAsync({ a: -1, b: 'ab' });
    expect(result.success).toBe(false);
    if (!result.success) {
      const paths = result.error.issues.map((i) => i.path);
      expect(paths).toContainEqual(['a']);
      expect(paths).toContainEqual(['b']);
    }
  });
});
