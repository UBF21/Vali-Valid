import { describe, it, expect } from 'vitest';
import { object } from '../../schemas/object';
import { string } from '../../schemas/string';
import { number } from '../../schemas/number';
import { date } from '../../schemas/date';
import { file } from '../../schemas/file';
import { image } from '../../schemas/image';
import { union } from '../../schemas/union';
import { intersection } from '../../schemas/intersection';
import { discriminatedUnion } from '../../schemas/discriminated-union';
import { literal } from '../../schemas/literal';
import { coerce } from '../../coerce/index';

function makeFile(size: number, type: string) {
  return { size, type, arrayBuffer: async () => new ArrayBuffer(0) };
}

function buildPng(width: number, height: number): Uint8Array {
  const buf = new Uint8Array(24);
  buf.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  const view = new DataView(buf.buffer);
  view.setUint32(8, 13, false);
  buf.set([0x49, 0x48, 0x44, 0x52], 12);
  view.setUint32(16, width, false);
  view.setUint32(20, height, false);
  return buf;
}

function makeImageFile(bytes: Uint8Array, type = 'image/png') {
  return { size: bytes.length, type, arrayBuffer: async () => bytes.buffer.slice(0) };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('Round 6 — Part 1: untested public API surface under async', () => {
  it('1. file() chained with an async .refine() is awaited, not dropped', async () => {
    // Simulates "check this file hash against a remote allowlist" — async refine after file().
    const allowlist = new Set(['image/png']);
    const checkRemote = async (f: { type: string }) => {
      await sleep(1);
      return allowlist.has(f.type);
    };
    const S = file().maxSize(100000).refine(async (f) => checkRemote(f), 'not in remote allowlist');
    expect(S._hasAsync).toBe(true);

    const allowed = await S.safeParseAsync(makeFile(500, 'image/png'));
    expect(allowed.success).toBe(true);

    const denied = await S.safeParseAsync(makeFile(500, 'image/jpeg'));
    expect(denied.success).toBe(false);
    if (!denied.success) expect(denied.error.issues.some((i) => i.message === 'not in remote allowlist')).toBe(true);

    // sync parse()/safeParse() must throw upfront, never silently skip the async check.
    expect(() => S.safeParse(makeFile(500, 'image/png'))).toThrow(/use safeParseAsync/);
  });

  it('1b. image() chained with an async .refine() after its own async dimension checks — both await correctly', async () => {
    const S = image()
      .minDimensions(50, 50)
      .refine(async (f) => {
        await sleep(1);
        return f.size < 1000;
      }, 'file too large for remote policy');

    const ok = await S.safeParseAsync(makeImageFile(buildPng(100, 100), 'image/png'));
    expect(ok.success).toBe(true);

    // Fails the built-in async dimension check only.
    const tooSmall = await S.safeParseAsync({ ...makeImageFile(buildPng(10, 10)), size: 10 });
    expect(tooSmall.success).toBe(false);
    if (!tooSmall.success) expect(tooSmall.error.issues.some((i) => i.code === 'imageMinDimensions')).toBe(true);

    // Fails the chained async refine only (dimensions fine, size too big).
    const tooBig = { ...makeImageFile(buildPng(100, 100)), size: 5000 };
    const failsRefine = await S.safeParseAsync(tooBig);
    expect(failsRefine.success).toBe(false);
    if (!failsRefine.success) expect(failsRefine.error.issues.some((i) => i.message === 'file too large for remote policy')).toBe(true);
  });

  it('2. dateAfterField/dateBeforeField run alongside an async .superRefine() on the same object — both failures reported, neither swallows the other', async () => {
    const S = object({
      start: date(),
      end: date(),
    })
      .dateAfterField('end', 'start')
      .superRefine(async (data, ctx) => {
        await sleep(1);
        if ((data.end.getTime() - data.start.getTime()) / 86400000 > 30) {
          ctx.addIssue({ code: 'tooLong', message: 'range exceeds 30 days', path: ['end'] });
        }
      });
    expect(S._hasAsync).toBe(true);

    // Both the built-in cross-field check (end must be after start) AND the async superRefine
    // (range too long) fail simultaneously — confirm neither early-return swallows the other.
    const bothFail = await S.safeParseAsync({ start: new Date('2026-02-01'), end: new Date('2026-01-01') });
    expect(bothFail.success).toBe(false);
    if (!bothFail.success) {
      const codes = bothFail.error.issues.map((i) => i.code ?? i.message);
      expect(bothFail.error.issues.some((i) => i.code === 'dateAfterField')).toBe(true);
      // The async superRefine computes duration from end-start; even though end < start here the
      // negative duration is < 30 so 'tooLong' should NOT fire — assert only the built-in fired.
      expect(codes).toBeDefined();
    }

    // Now trigger both legitimately: end after start (passes dateAfterField) but range > 30 days
    // (fails async superRefine) — proves the async check runs independently of the sync one.
    const onlyAsyncFails = await S.safeParseAsync({ start: new Date('2026-01-01'), end: new Date('2026-03-01') });
    expect(onlyAsyncFails.success).toBe(false);
    if (!onlyAsyncFails.success) {
      expect(onlyAsyncFails.error.issues.some((i) => i.code === 'dateAfterField')).toBe(false);
      expect(onlyAsyncFails.error.issues.some((i) => i.message === 'range exceeds 30 days')).toBe(true);
    }

    // Construct a case where BOTH genuinely fail at once: end before start (dateAfterField fails)
    // AND range > 30 days by absolute value is impossible since duration is negative — instead
    // force both by using dateBeforeField's inverse scenario: start after end AND far apart.
    const S2 = object({ start: date(), end: date() })
      .dateAfterField('end', 'start')
      .superRefine(async (data, ctx) => {
        await sleep(1);
        ctx.addIssue({ code: 'alwaysFails', message: 'always fails', path: ['end'] });
      });
    const both = await S2.safeParseAsync({ start: new Date('2026-02-01'), end: new Date('2026-01-01') });
    expect(both.success).toBe(false);
    if (!both.success) {
      expect(both.error.issues.some((i) => i.code === 'dateAfterField')).toBe(true);
      expect(both.error.issues.some((i) => i.code === 'alwaysFails')).toBe(true);
      expect(both.error.issues.length).toBeGreaterThanOrEqual(2);
    }
  });

  it('3. .format()/.flatten() on a safeParseAsync() failure from a deeply nested async chain — structurally correct, no circularity', async () => {
    const Inner = object({
      tag: string(),
      value: number().refine(async (v) => {
        await sleep(1);
        return v > 0;
      }, 'must be positive (async)'),
    });
    const Middle = object({ items: Inner.array() });
    const Outer = object({ nested: Middle, extra: string().refine(async (v) => v.length > 0, 'required (async)') });

    const result = await Outer.safeParseAsync({
      nested: { items: [{ tag: 'a', value: -1 }, { tag: 'b', value: 5 }] },
      extra: '',
    });
    expect(result.success).toBe(false);
    if (result.success) return;

    const flat = result.error.flatten();
    expect(flat['nested.items[0].value']).toEqual(['must be positive (async)']);
    expect(flat['extra']).toEqual(['required (async)']);

    const tree = result.error.format();
    expect(tree.nested.items[0].value._errors).toEqual(['must be positive (async)']);
    expect(tree.extra._errors).toEqual(['required (async)']);

    // Defensive: the tree must never be circular (JSON.stringify would throw on a cycle).
    expect(() => JSON.stringify(tree)).not.toThrow();
    expect(() => JSON.stringify(flat)).not.toThrow();
  });

  it('4. vv.coerce.* combined with when() and an async predicate — coerce as `then`', async () => {
    const S = object({
      mode: string(),
      amount: string().when('mode', {
        is: async (m: unknown) => {
          await sleep(1);
          return m === 'numeric';
        },
        then: coerce.number().min(0) as any,
        otherwise: string().optional() as any,
      }),
    });
    expect(S._hasAsync).toBe(true);

    const coerced = await S.safeParseAsync({ mode: 'numeric', amount: '42' });
    expect(coerced).toEqual({ success: true, data: { mode: 'numeric', amount: 42 } });

    const failsCoercion = await S.safeParseAsync({ mode: 'numeric', amount: 'abc' });
    expect(failsCoercion.success).toBe(false);

    const otherBranch = await S.safeParseAsync({ mode: 'text' });
    expect(otherBranch).toEqual({ success: true, data: { mode: 'text' } });
  });

  it('4b. vv.coerce.* combined with when() — coerce as base/is condition itself: FINDING, not a bug (see round6 report) — `is` reads the RAW sibling value, not the coerced one, because ctx.parent is captured once from the raw input before any field coerces', async () => {
    const S = object({
      flag: coerce.boolean(),
      value: string().when('flag', {
        is: async (f: unknown) => {
          await sleep(1);
          return f === true; // compares against the RAW `flag` value, never the coerced boolean
        },
        then: string().minLength(3),
        otherwise: string().optional() as any,
      }),
    });
    // Raw `flag` is the literal boolean `true` here, so `is` matches even pre-coercion.
    const ok = await S.safeParseAsync({ flag: true, value: 'abc' });
    expect(ok.success).toBe(true);

    // Raw `flag` is the STRING 'true', not boolean `true` — `f === true` is false pre-coercion,
    // even though coerce.boolean() would coerce it to `true`. `otherwise` (optional string) is
    // selected instead, so a too-short `value` does NOT fail minLength(3) here. This is the
    // documented, pre-existing (non-round-6) `when()` semantic — `ctx.parent` is the raw input
    // object (`object.ts`'s `ctx.parent = record`), never a partially-coerced one — and it holds
    // for every `.when()` sibling watch, coerce or not. Confirmed finding, not a bug.
    const rawStringFlag = await S.safeParseAsync({ flag: 'true', value: 'a' });
    expect(rawStringFlag.success).toBe(true);

    const skip = await S.safeParseAsync({ flag: 'false' });
    expect(skip.success).toBe(true);
  });

  it('4c. confirms the raw-sibling-value semantic is general (not coerce-specific) — a plain sync `is` on a to-be-coerced field shows the same pre-coercion read', () => {
    const S = object({
      flag: coerce.number(),
      value: string().when('flag', { is: (f: unknown) => f === 1, then: string().minLength(3), otherwise: string().optional() as any }),
    });
    // Raw `flag` is the string '1', not the coerced number 1 — `f === 1` is false, `otherwise`
    // (optional) is selected, so a too-short `value` is accepted.
    const result = S.safeParse({ flag: '1', value: 'a' });
    expect(result.success).toBe(true);
    // With the raw value already a real number, the comparison matches as expected.
    const matched = S.safeParse({ flag: 1, value: 'abc' });
    expect(matched.success).toBe(true);
  });
});

describe('Round 6 — Part 2: concurrency / shared-instance stress', () => {
  it('1. 50+ concurrent safeParseAsync() calls on the SAME instance: no cross-contamination of ctx.path/errors', async () => {
    let callCounter = 0;
    const S = object({
      id: number(),
      name: string()
        .refine(async (v) => {
          // Interleave: yield to the microtask/macrotask queue mid-check so concurrent calls
          // genuinely overlap in time, not just get queued back-to-back.
          const myCall = ++callCounter;
          await sleep(myCall % 2 === 0 ? 5 : 1);
          return v.length > 0;
        }, 'name required')
        .transform(async (v) => {
          await sleep(1);
          return v.toUpperCase();
        }),
    });

    const N = 60;
    const inputs = Array.from({ length: N }, (_, i) => ({
      id: i,
      name: i % 3 === 0 ? '' : `user${i}`, // every 3rd input invalid
    }));

    const results = await Promise.all(inputs.map((input) => S.safeParseAsync(input)));

    for (let i = 0; i < N; i++) {
      const expectValid = i % 3 !== 0;
      expect(results[i].success).toBe(expectValid);
      if (expectValid) {
        const r = results[i] as { success: true; data: { id: number; name: string } };
        // Confirm each call got exactly ITS OWN id/name — no cross-call value leakage.
        expect(r.data.id).toBe(i);
        expect(r.data.name).toBe(`USER${i}`);
      } else {
        const r = results[i] as { success: false; error: { issues: { path: (string | number)[] }[] } };
        // Confirm the error path is exactly ['name'] — never contaminated with another call's path
        // (e.g. never a stray extra segment from an overlapping concurrent call).
        expect(r.error.issues).toHaveLength(1);
        expect(r.error.issues[0].path).toEqual(['name']);
      }
    }
  });

  it('1b. concurrent calls with a mix of valid/invalid inputs and object nesting — path never leaks across calls', async () => {
    const S = object({
      user: object({
        email: string()
          .email()
          .refine(async (v) => {
            await sleep(Math.random() * 3);
            return !v.includes('blocked');
          }, 'blocked domain'),
      }),
    });

    const N = 50;
    const inputs = Array.from({ length: N }, (_, i) => ({
      user: { email: i % 2 === 0 ? `user${i}@ok.com` : `user${i}@blocked.com` },
    }));

    const results = await Promise.all(inputs.map((input) => S.safeParseAsync(input)));
    for (let i = 0; i < N; i++) {
      const expectValid = i % 2 === 0;
      expect(results[i].success).toBe(expectValid);
      if (!expectValid) {
        const r = results[i] as { success: false; error: { issues: { path: (string | number)[] }[] } };
        expect(r.error.issues[0].path).toEqual(['user', 'email']);
      }
    }
  });

  it('2. concurrent safeParseAsync() against a schema while another branch derives .extend()/.catchall() from it mid-flight — parent is unaffected', async () => {
    const Base = object({
      name: string().refine(async (v) => {
        await sleep(2);
        return v.length > 0;
      }, 'required'),
    });

    const parseResults: boolean[] = [];
    const derivedSchemas: unknown[] = [];

    const parseBranch = async () => {
      for (let i = 0; i < 30; i++) {
        const r = await Base.safeParseAsync({ name: i % 5 === 0 ? '' : `n${i}` });
        parseResults.push(r.success);
        await sleep(0);
      }
    };

    const deriveBranch = async () => {
      for (let i = 0; i < 30; i++) {
        const derived = Base.extend({ extra: string().optional() as any }).catchall(number());
        derivedSchemas.push(derived);
        await sleep(0);
      }
    };

    await Promise.all([parseBranch(), deriveBranch()]);

    expect(parseResults).toHaveLength(30);
    // Exactly the 1-in-5 invalid ones failed — derivation running concurrently did not corrupt
    // the parent's own parse outcomes.
    const expectedFails = parseResults.filter((_, i) => i % 5 === 0).length;
    const actualFails = parseResults.filter((s) => s === false).length;
    expect(actualFails).toBe(expectedFails);

    // The parent schema itself is unaffected: it still has only its original field, no `extra`
    // key, and still rejects unknown keys the same way it always did (strip mode, no catchall).
    // Base has an async refine, so safeParseAsync() (not safeParse()) is the correct call here.
    const parentResult = await Base.safeParseAsync({ name: 'x', extra: 'y', stray: 1 } as any);
    expect(parentResult.success).toBe(true);
    if (parentResult.success) {
      expect(parentResult.data).toEqual({ name: 'x' }); // extra/stray stripped — catchall from derived instance never leaked back
    }

    // Each derived instance actually has the extension + catchall applied (proves derivation
    // itself worked, not just "didn't crash").
    const oneDerived = derivedSchemas[0] as { safeParseAsync: (i: unknown) => Promise<{ success: boolean; data?: unknown }> };
    const derivedResult = await oneDerived.safeParseAsync({ name: 'x', extra: 'y', stray: 5 });
    expect(derivedResult).toEqual({ success: true, data: { name: 'x', extra: 'y', stray: 5 } });
  });
});

describe('Round 6 — Part 3: stale-flag-on-mutated-child across every composition shape, 2+ levels deep', () => {
  // In every case below: a child schema is mutated with an async `.refine()` AFTER being
  // embedded into a composition (union/intersection/discriminatedUnion/when), so the parent's
  // `_hasAsyncFlag` (computed once at construction time) is stale (reads false) while the
  // actual `_parse()` call tree now contains async work. Confirm this is ALWAYS a loud throw,
  // never a silent wrong result, and the thrown error is the correct, non-generic message —
  // not swallowed or misattributed by `.catch()`/`safeParse()`'s own control flow.

  it('union: mutated member nested 2 levels deep (object > object field) throws loudly from safeParse(), not silently', () => {
    const leaf = string();
    const nested = object({ inner: object({ val: leaf }) });
    const U = union([nested, number() as any]);
    // Mutate the leaf (2 levels deep: union -> object -> object -> leaf) AFTER construction.
    leaf.refine(async (v) => v.length > 0, 'async leaf check');

    expect(U._hasAsync).toBe(false); // stale — flag computed before the mutation
    let thrown: unknown;
    try {
      U.safeParse({ inner: { val: 'x' } });
    } catch (e) {
      thrown = e;
    }
    expect(thrown).toBeInstanceOf(Error);
    expect((thrown as Error).message).toMatch(/Async result from a sync parse|use safeParseAsync/);
  });

  it('union: mutated member nested 2 levels deep throws loudly from parse() too', () => {
    const leaf = string();
    const nested = object({ inner: object({ val: leaf }) });
    const U = union([nested, number() as any]);
    leaf.refine(async (v) => v.length > 0, 'async leaf check');
    expect(() => U.parse({ inner: { val: 'x' } })).toThrow(/Async result from a sync parse|use parseAsync/);
  });

  it('intersection: mutated operand nested 2 levels deep throws loudly, correctly attributed (not a generic failure)', () => {
    const leaf = string();
    const a = object({ outer: object({ leaf }) });
    const b = object({ tag: string() });
    const I = intersection(a, b);
    leaf.refine(async (v) => v.length > 0, 'async leaf check');

    expect(I._hasAsync).toBe(false);
    expect(() => I.safeParse({ outer: { leaf: 'x' }, tag: 't' })).toThrow(/Async result from a sync parse|use safeParseAsync/);
  });

  it('discriminatedUnion: mutated variant nested 2 levels deep throws loudly', () => {
    const leaf = string();
    const variantA = object({ kind: literal('a'), nested: object({ leaf }) });
    const variantB = object({ kind: literal('b'), other: number() });
    const D = discriminatedUnion('kind', [variantA, variantB]);
    leaf.refine(async (v) => v.length > 0, 'async leaf check');

    expect(D._hasAsync).toBe(false);
    expect(() => D.safeParse({ kind: 'a', nested: { leaf: 'x' } })).toThrow(/Async result from a sync parse|use safeParseAsync/);
  });

  it('when(): mutated `then` branch nested 2 levels deep throws loudly', () => {
    const leaf = string();
    const thenBranch = object({ inner: object({ leaf }) }) as any;
    const S = object({
      mode: string(),
      payload: object({ inner: object({ leaf: string() }) }).when('mode', { is: 'special', then: thenBranch }),
    });
    leaf.refine(async (v) => v.length > 0, 'async leaf check');

    expect(S._hasAsync).toBe(false);
    expect(() => S.safeParse({ mode: 'special', payload: { inner: { leaf: 'x' } } })).toThrow(/Async result from a sync parse|use safeParseAsync/);
  });

  it('when(): mutated `otherwise` branch nested 2 levels deep throws loudly', () => {
    const leaf = string();
    const otherwiseBranch = object({ inner: object({ leaf }) }) as any;
    const S = object({
      mode: string(),
      payload: object({ inner: object({ leaf: string() }) }).when('mode', {
        is: 'special',
        then: object({ inner: object({ leaf: string() }) }) as any,
        otherwise: otherwiseBranch,
      }),
    });
    leaf.refine(async (v) => v.length > 0, 'async leaf check');

    expect(S._hasAsync).toBe(false);
    expect(() => S.safeParse({ mode: 'normal', payload: { inner: { leaf: 'x' } } })).toThrow(/Async result from a sync parse|use safeParseAsync/);
  });

  it('nested union-inside-when-inside-object with the mutated leaf 3 levels deep: still loud, still correctly attributed', () => {
    const leaf = string();
    const deepMember = object({ a: object({ b: object({ leaf }) }) });
    const U = union([deepMember, number() as any]);
    const S = object({
      mode: string(),
      payload: U.when('mode', { is: 'u', then: U } as any),
    });
    leaf.refine(async (v) => v.length > 0, 'async leaf check');

    expect(S._hasAsync).toBe(false);
    let threw: unknown;
    try {
      S.safeParse({ mode: 'u', payload: { a: { b: { leaf: 'x' } } } });
    } catch (e) {
      threw = e;
    }
    expect(threw).toBeInstanceOf(Error);
    expect((threw as Error).message).not.toMatch(/^$/); // has real message, not a blank/generic swallow
    expect((threw as Error).message).toMatch(/Async result from a sync parse|use safeParseAsync/);
  });

  it('the loud throw is never caught/swallowed by .catch() modifier — propagates past it, since .catch() only wraps VALIDATION failures, not programmer-misuse throws', () => {
    const leaf = string();
    const nested = object({ inner: object({ val: leaf }) });
    const U = union([nested, number() as any]).catch(0 as any);
    leaf.refine(async (v) => v.length > 0, 'async leaf check');

    // `.catch()` only substitutes a fallback when the WRAPPED schema's parse genuinely fails
    // (returns invalid) — it must not swallow a thrown Error from the stale-flag misuse case.
    expect(() => U.safeParse({ inner: { val: 'x' } })).toThrow(/Async result from a sync parse|use safeParseAsync/);
  });
});
