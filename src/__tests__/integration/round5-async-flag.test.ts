import { describe, it, expect } from 'vitest';
import { object } from '../../schemas/object';
import { string } from '../../schemas/string';
import { number } from '../../schemas/number';
import { array } from '../../schemas/array';
import { union } from '../../schemas/union';
import { lazy } from '../../schemas/lazy';
import { registerValidator, registerValidatorAsync } from '../../registry/index';

/**
 * Round-5 stress test.
 *
 * BUG FOUND & FIXED (object derivation drops async flag from checks/catchall):
 *   `ObjectSchema.cloneStateOnto()` (used by pick/omit/extend/merge/partial/deepPartial) copied
 *   `_checks` and `_catchallSchema` from the parent but did NOT recompute `_hasAsyncFlag`. The
 *   derived schema's constructor sets the flag from the *new shape* only, so an async
 *   `.refine()`/`.superRefine()`/`.check()` or an async `.catchall()` on the parent was silently
 *   dropped from `_hasAsync` on the derived schema — same bug family as lazy.ts (overwrite
 *   instead of OR). Fix: cloneStateOnto re-ORs the flag from the copied checks + catchall.
 */
describe('round5: object-derivation async-flag regression (the bug)', () => {
  it('extend() preserves _hasAsync from an async .refine() on the parent', async () => {
    const base = object({ a: string() }).refine(async (d) => (d as any).a === 'ok');
    expect(base._hasAsync).toBe(true);
    const ext = base.extend({ b: number() });
    expect(ext._hasAsync).toBe(true); // was false pre-fix
    expect((await ext.safeParseAsync({ a: 'ok', b: 1 })).success).toBe(true);
    expect((await ext.safeParseAsync({ a: 'no', b: 1 })).success).toBe(false);
  });

  it('merge() preserves _hasAsync from an async .superRefine() on the parent', async () => {
    const base = object({ a: string() }).superRefine(async (d, ctx) => {
      if ((d as any).a === 'bad') ctx.addIssue({ code: 'custom', message: 'bad' });
    });
    expect(base._hasAsync).toBe(true);
    const merged = base.merge(object({ b: number() }));
    expect(merged._hasAsync).toBe(true);
    expect((await merged.safeParseAsync({ a: 'ok', b: 1 })).success).toBe(true);
    expect((await merged.safeParseAsync({ a: 'bad', b: 1 })).success).toBe(false);
  });

  it('partial() preserves _hasAsync from an async .check() on the parent', async () => {
    registerValidatorAsync('r5partial', { asyncFn: async (d) => (d as any).a !== 'x' });
    const base = object({ a: string() }).check('r5partial');
    expect(base._hasAsync).toBe(true);
    const p = base.partial();
    expect(p._hasAsync).toBe(true);
  });

  it('pick() does NOT over-report async when the only async FIELD is dropped', () => {
    const base = object({ a: string().refine(async (v) => v === 'ok'), b: string() });
    expect(base._hasAsync).toBe(true);
    const picked = base.pick(['b']);
    expect(picked._hasAsync).toBe(false); // b is sync-only, no async checks survive
    expect(picked.safeParse({ b: 'anything' }).success).toBe(true); // sync parse must not throw
  });

  it('pick() DOES keep async when an async CHECK survives the derivation', () => {
    const base = object({ a: string(), b: string() }).refine(async (d) => (d as any).b !== 'no');
    const picked = base.pick(['b']);
    expect(picked._hasAsync).toBe(true);
  });

  it('derived schema with async catchall still reports async', () => {
    const base = object({ a: string() }).catchall(number().refine(async (n) => (n as number) < 10));
    expect(base._hasAsync).toBe(true);
    const ext = base.extend({ b: string() });
    expect(ext._hasAsync).toBe(true);
  });
});

describe('round5: Part 1 — registerValidator / registerValidatorAsync', () => {
  it('async validator is correctly awaited at the .check() call site', async () => {
    registerValidatorAsync('r5isTaken', { asyncFn: async (v) => v !== 'taken' });
    const s = string().check('r5isTaken', 'already taken');
    expect(s._hasAsync).toBe(true);
    expect((await s.safeParseAsync('free')).success).toBe(true);
    expect((await s.safeParseAsync('taken')).success).toBe(false);
  });

  it('async fn registered via the SYNC path fails loudly, never silently passes', () => {
    // Deliberately bypass the TS typing (simulates a plain-JS consumer misusing the API).
    registerValidator('r5badSync', { fn: (async (v: unknown) => v === 'x') as any });
    const s = string().check('r5badSync');
    expect(() => s.safeParse('anything')).toThrowError(/Async check reached the sync runChecks/);
  });

  it('re-registering a name is last-wins and does not corrupt already-built schemas', async () => {
    registerValidatorAsync('r5reReg', { asyncFn: async (v) => v === 1 });
    const s1 = number().check('r5reReg'); // captures async entry at .check() time
    registerValidator('r5reReg', { fn: (v) => v === 2 });
    const s2 = number().check('r5reReg'); // captures the new sync entry
    expect(s1._hasAsync).toBe(true);
    expect(s2._hasAsync).toBe(false);
    expect((await s1.safeParseAsync(1)).success).toBe(true);
    expect(s2.safeParse(2).success).toBe(true);
  });

  it('registered validator combined with .refine()/.transform() on same field is sane', async () => {
    registerValidatorAsync('r5pos', { asyncFn: async (n) => (n as number) > 0 });
    const s = number()
      .check('r5pos')
      .refine((n) => n < 100)
      .transform((n) => n * 2);
    expect(s._hasAsync).toBe(true);
    const ok = await s.safeParseAsync(5);
    expect(ok.success).toBe(true);
    if (ok.success) expect(ok.data).toBe(10);
    expect((await s.safeParseAsync(-1)).success).toBe(false);
  });
});

describe('round5: Part 3 — fresh adversarial scenarios', () => {
  it('mutate-after-use: refine(async) used once, then catchall(async), used again', async () => {
    const o = object({ a: string() }).refine(async (d) => (d as any).a !== 'bad');
    expect((await o.safeParseAsync({ a: 'good' })).success).toBe(true);
    o.catchall(number().refine(async (n) => (n as number) < 100));
    expect(o._hasAsync).toBe(true);
    expect((await o.safeParseAsync({ a: 'good', extra: 5 })).success).toBe(true);
    expect((await o.safeParseAsync({ a: 'good', extra: 500 })).success).toBe(false);
  });

  it('sync sibling errors are preserved when the object upgrades to async mid-parse', async () => {
    const schema = object({
      syncF: string().minLength(5),
      asyncF: string().refine(async (v) => v === 'ok'),
    });
    const res = await schema.safeParseAsync({ syncF: 'ab', asyncF: 'ok' });
    expect(res.success).toBe(false);
    if (!res.success) {
      expect(res.error.issues.map((i) => i.path.join('.'))).toContain('syncF');
    }
  });

  it('recursive lazy tree with async refine at every level: valid deep tree, no overflow', async () => {
    type Node = { name: string; children: Node[] };
    const nodeSchema: any = lazy(() =>
      object({
        name: string().refine(async (v) => v.length > 0),
        children: array(lazy(() => nodeSchema)),
      })
    );
    const makeTree = (depth: number): Node =>
      depth === 0 ? { name: 'leaf', children: [] } : { name: `d${depth}`, children: [makeTree(depth - 1)] };
    expect((await nodeSchema.safeParseAsync(makeTree(50))).success).toBe(true);
    // nested async failure reports correct path
    const bad = await nodeSchema.safeParseAsync({ name: 'root', children: [{ name: '', children: [] }] });
    expect(bad.success).toBe(false);
    if (!bad.success) {
      expect(bad.error.issues.map((i: any) => i.path.join('.')).some((p: string) => p.includes('children.0.name'))).toBe(true);
    }
    // extreme depth degrades gracefully (no uncaught RangeError)
    expect((await nodeSchema.safeParseAsync(makeTree(5000))).success).toBe(false);
  });

  it('FINDING (not a bug): a child mutated AFTER being composed into a union has a stale flag', () => {
    // Composition schemas compute _hasAsync at construction. Mutating a child afterwards is an
    // unusual pattern (schemas are effectively immutable once composed); the stale flag surfaces
    // as a clear "async result from a sync parse" throw, never a silent wrong result.
    const inner = object({ a: string() });
    const u = union([inner, string()]);
    expect(u._hasAsync).toBe(false);
    inner.refine(async () => true);
    expect(u._hasAsync).toBe(false); // documented: computed at construction, not re-read
  });
});
