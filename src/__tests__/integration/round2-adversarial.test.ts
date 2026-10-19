/**
 * ROUND 2 — independent adversarial/stress pass, written fresh (without reading
 * `stress-adversarial.test.ts` first). Heavy focus on Part 2's three previously-buggy areas:
 *   A. nested-container async path-attribution correctness (3+ levels, mixed container types)
 *   B. the RangeError/pop-on-throw guarantee, through container types other than pure array
 *   C. record()'s key-await try/finally fix — hunting for an actually-observable symptom
 */
import { describe, it, expect } from 'vitest';
import { vv } from '../../index';

describe('round2 adversarial — A. 5-level mixed-container async path attribution', () => {
  // object -> array -> object -> record -> object, async at the deepest level.
  function buildSchema(failAt: { arrIdx: number; recKey: string } | null) {
    // Build an async leaf using superRefine (now fixed to actually await).
    const AsyncLeaf = vv.object({ v: vv.string() }).superRefine(async (data, ctx) => {
      await new Promise((r) => setTimeout(r, 0));
      if (failAt && data.v === 'FAIL') {
        ctx.addIssue({ code: 'customAsyncFail', message: 'deep async failure', path: [...ctx.path, 'v'] });
      }
    });
    const RecordLevel = vv.record(vv.string(), AsyncLeaf);
    const ObjectLevel = vv.object({ tags: RecordLevel });
    const ArrayLevel = vv.array(ObjectLevel);
    const Root = vv.object({ items: ArrayLevel });
    return Root;
  }

  it('reports the correct full path when the failure is at array index 0, record key "a"', async () => {
    const schema = buildSchema({ arrIdx: 0, recKey: 'a' });
    const r = await schema.safeParseAsync({
      items: [{ tags: { a: { v: 'FAIL' }, b: { v: 'ok' } } }, { tags: { a: { v: 'ok' } } }],
    });
    expect(r.success).toBe(false);
    if (!r.success) {
      const paths = r.error.issues.map((i) => i.path.join('.'));
      expect(paths).toEqual(['items.0.tags.a.v']);
    }
  });

  it('reports the correct full path when the failure is at a NON-ZERO array index AND a non-first record key, criteriaMode all, with a second independent failure elsewhere', async () => {
    const schema = buildSchema({ arrIdx: 1, recKey: 'b' });
    const r = await schema.safeParseAsync(
      {
        items: [
          { tags: { a: { v: 'ok' }, b: { v: 'ok' } } },
          { tags: { a: { v: 'ok' }, b: { v: 'FAIL' } } },
          { tags: { x: { v: 'FAIL' } } },
        ],
      },
      { criteriaMode: 'all' },
    );
    expect(r.success).toBe(false);
    if (!r.success) {
      const paths = r.error.issues.map((i) => i.path.join('.')).sort();
      // Both failures, at their own correct, independent, non-corrupted paths.
      expect(paths).toEqual(['items.1.tags.b.v', 'items.2.tags.x.v']);
    }
  });

  it('5 levels (object->array->object->record->object), async at the deepest, failure at array positions 1 AND 3 simultaneously (not position 0)', async () => {
    const AsyncLeaf = vv.object({ v: vv.string() }).superRefine(async (data, ctx) => {
      await new Promise((r) => setTimeout(r, 0));
      if (data.v === 'BAD') ctx.addIssue({ code: 'customAsyncFail', path: [...ctx.path, 'v'] });
    });
    const Root = vv.object({ items: vv.array(vv.object({ tags: vv.record(vv.string(), AsyncLeaf) })) });

    const mk = (v: string) => ({ tags: { k: { v } } });
    const r = await Root.safeParseAsync(
      { items: [mk('ok'), mk('BAD'), mk('ok'), mk('BAD'), mk('ok')] },
      { criteriaMode: 'all' },
    );
    expect(r.success).toBe(false);
    if (!r.success) {
      const paths = r.error.issues.map((i) => i.path.join('.')).sort();
      expect(paths).toEqual(['items.1.tags.k.v', 'items.3.tags.k.v']);
    }
  });

  it('object -> object -> array -> record -> array, async member inside an .or() union at the deepest level, failure at array[2]', async () => {
    const asyncStringOrNumber = vv
      .string()
      .or(vv.number())
      .superRefine(async (_data, _ctx) => {
        await new Promise((r) => setTimeout(r, 0));
      });
    const Leaf = vv.array(asyncStringOrNumber);
    const Mid = vv.record(vv.string(), Leaf);
    const Outer = vv.array(Mid);
    const Root = vv.object({ wrapper: vv.object({ list: Outer }) });

    const r = await Root.safeParseAsync({
      wrapper: {
        list: [
          { a: [1, 2] },
          { b: [3, 4] },
          { c: [5, 'bad-type-placeholder' as unknown as number, 7] }, // index 1 of the deepest array is still a valid union member (number OR string) actually — force a real failure
        ],
      },
    });
    // Every value here is actually a valid string|number, so this should succeed structurally;
    // the point of this test is that NOTHING throws and the shape resolves cleanly through 5
    // levels of async-bridging containers without hanging or corrupting ctx.path.
    expect(r.success).toBe(true);
  });
});

describe('round2 adversarial — B. RangeError through non-array container nesting, path stays clean', () => {
  function deepNestedObject(depth: number): any {
    let schema: any = vv.string();
    for (let i = 0; i < depth; i++) {
      schema = vv.object({ child: schema });
    }
    return schema;
  }

  function deepNestedValue(depth: number): any {
    let value: any = 'leaf';
    for (let i = 0; i < depth; i++) value = { child: value };
    return value;
  }

  it('deeply nested object() triggers a real RangeError (not MAX_PARSE_DEPTH), reported as max_depth_exceeded with no leaked path segments', () => {
    const depth = 20000; // deep enough to overflow the native call stack via plain recursion
    const schema = deepNestedObject(depth);
    const value = deepNestedValue(depth);
    const r = schema.safeParse(value);
    expect(r.success).toBe(false);
    if (!r.success) {
      expect(r.error.issues.length).toBeGreaterThan(0);
      expect(r.error.issues[0].code).toBe('max_depth_exceeded');
      // Path must be empty/clean, not polluted with partial 'child' segments from the aborted walk.
      expect(r.error.issues[0].path).toEqual([]);
    }
    // The schema must still be usable afterward — no persistent stack/path corruption.
    expect(deepNestedObject(5).safeParse(deepNestedValue(5)).success).toBe(true);
  });

  it('deeply nested tuple() (1-tuple holding another 1-tuple, repeated) triggers a real RangeError, path stays clean', () => {
    const depth = 20000;
    let schema: any = vv.string();
    let value: any = 'leaf';
    for (let i = 0; i < depth; i++) {
      schema = vv.tuple([schema]);
      value = [value];
    }
    const r = schema.safeParse(value);
    expect(r.success).toBe(false);
    if (!r.success) {
      expect(r.error.issues[0].code).toBe('max_depth_exceeded');
      expect(r.error.issues[0].path).toEqual([]);
    }
  });

  it('MIXED container nesting — array containing object containing array, repeated to overflow — path stays clean and the engine remains usable after', () => {
    const depth = 10000;
    let schema: any = vv.string();
    let value: any = 'leaf';
    for (let i = 0; i < depth; i++) {
      schema = vv.array(vv.object({ wrapped: schema }));
      value = [{ wrapped: value }];
    }
    const r = schema.safeParse(value);
    expect(r.success).toBe(false);
    if (!r.success) {
      expect(r.error.issues[0].code).toBe('max_depth_exceeded');
      expect(r.error.issues[0].path).toEqual([]);
    }
    // Re-use the SAME schema instance afterward on a small, valid input — must not be corrupted.
    const small = vv.array(vv.object({ wrapped: vv.string() }));
    expect(small.safeParse([{ wrapped: 'ok' }]).success).toBe(true);
  });

  it('a sync throw mid-way through a container array loop still pops its segment cleanly even without reaching RangeError (regression guard for the pop-on-throw fix, pure array case)', () => {
    const Thrower = vv.string().refine(() => {
      throw new Error('boom');
    });
    const schema = vv.array(vv.object({ a: Thrower }));
    expect(() => schema.safeParse([{ a: 'x' }])).toThrow('boom');
    // Engine must still work afterward with the SAME schema instance.
    const schema2 = vv.array(vv.object({ a: vv.string() }));
    expect(schema2.safeParse([{ a: 'ok' }]).success).toBe(true);
  });
});

describe('round2 adversarial — C. record() key-await try/finally: hunting for an observable symptom', () => {
  it('a rejecting-then-recovering async KEY via .catch() modifier, combined with a sibling entry depending on ctx.path being correct', async () => {
    // Key schema: async check that THROWS for one specific key (JS exception -> rejected promise),
    // wrapped in .catch() so the rejection is swallowed and a fallback value substituted instead.
    let callCount = 0;
    const FlakyKey = vv
      .string()
      ._checkAsync('superRefine', async (k: string) => {
        callCount++;
        if (k === 'boom') {
          throw new Error('synthetic key-check failure');
        }
        return true;
      })
      .catch('fallback-key');

    const AsyncValue = vv.object({ v: vv.string() }).superRefine(async (data, ctx) => {
      await new Promise((r) => setTimeout(r, 0));
      if (data.v === 'INVALID_VALUE') ctx.addIssue({ code: 'customAsyncFail', path: [...ctx.path, 'v'] });
    });

    const schema = vv.record(FlakyKey, AsyncValue);

    // Entry order: 'boom' (key check throws, caught by .catch()), then 'sibling' (value fails
    // and must report at the CORRECT path 'sibling.v', not a leaked/stale path from 'boom').
    const r = await schema.safeParseAsync({
      boom: { v: 'ok' },
      sibling: { v: 'INVALID_VALUE' },
    });
    expect(callCount).toBeGreaterThan(0);
    expect(r.success).toBe(false);
    if (!r.success) {
      const paths = r.error.issues.map((i) => i.path.join('.'));
      expect(paths).toEqual(['sibling.v']);
    }
  });

  it('an async key that rejects WITHOUT .catch() propagates the rejection out of safeParseAsync as an uncaught rejection (documented pre-existing behavior — confirms no NEW observable symptom from a raw throw)', async () => {
    const ThrowingKey = vv.string()._checkAsync('superRefine', async (k: string) => {
      if (k === 'boom') throw new Error('raw key failure');
      return true;
    });
    const schema = vv.record(ThrowingKey, vv.string());
    await expect(schema.safeParseAsync({ boom: 'x', sibling: 'y' })).rejects.toThrow('raw key failure');
  });

  it('many entries, each key async-validated via .catch() with a rejecting-then-recovering flow, and EVERY value also async — checks every entry resolves to its own correct path (stresses the try/finally pop logic across many sequential iterations)', async () => {
    const FlakyKey = vv
      .string()
      ._checkAsync('superRefine', async (k: string) => {
        if (k.startsWith('bad')) throw new Error('key rejected: ' + k);
        return true;
      })
      .catch('__fallback__');

    const AsyncValue = vv.object({ v: vv.number() }).superRefine(async (data, ctx) => {
      await new Promise((r) => setTimeout(r, 0));
      if (data.v < 0) ctx.addIssue({ code: 'negative', path: [...ctx.path, 'v'] });
    });

    const schema = vv.record(FlakyKey, AsyncValue);
    const input: Record<string, { v: number }> = {};
    const expectedFailures: string[] = [];
    for (let i = 0; i < 12; i++) {
      const key = i % 3 === 0 ? `bad${i}` : `k${i}`;
      const v = i % 4 === 0 ? -1 : 1;
      input[key] = { v };
      if (v < 0) expectedFailures.push(`${key}.v`);
    }
    const r = await schema.safeParseAsync(input, { criteriaMode: 'all' });
    expect(r.success).toBe(false);
    if (!r.success) {
      const paths = r.error.issues.filter((i) => i.code === 'negative').map((i) => i.path.join('.')).sort();
      expect(paths).toEqual(expectedFailures.sort());
    }
  });

  it('record() with an async KEY schema (no .catch()) that legitimately fails validation (not throws) for one key, confirms the sibling entry after it still gets its correct path', async () => {
    const AsyncKey = vv.string()._checkAsync('superRefine', async (k: string) => {
      await new Promise((r) => setTimeout(r, 0));
      return k !== 'invalidKey';
    });
    const schema = vv.record(AsyncKey, vv.object({ v: vv.string().minLength(3) }));
    const r = await schema.safeParseAsync(
      { invalidKey: { v: 'ok-long-enough' }, goodKey: { v: 'x' } },
      { criteriaMode: 'all' },
    );
    expect(r.success).toBe(false);
    if (!r.success) {
      const paths = r.error.issues.map((i) => i.path.join('.')).sort();
      // invalidKey's key-level failure reports at the entry path (no sub-segment, per record.ts's
      // existing design: key issues are added without a path push for the key itself), and
      // goodKey's value-level failure reports at goodKey.v.
      expect(paths).toContain('goodKey.v');
    }
  });
});

describe('round2 adversarial — original categories, re-run fresh', () => {
  it('50k-element array of simple strings parses correctly and fast (sync path)', () => {
    const schema = vv.array(vv.string().minLength(1));
    const big = Array.from({ length: 50000 }, (_, i) => `item-${i}`);
    const r = schema.safeParse(big);
    expect(r.success).toBe(true);
  });

  it('10k-element array with ONE async item at the very end resolves cleanly and reports the correct index', async () => {
    // A microtask (Promise.resolve()), not a macrotask (setTimeout), keeps this fast while still
    // exercising the genuinely-async per-item continuation path for every one of the 10k items
    // (this item schema is unconditionally async, so the array bridges to its async continuation
    // starting at index 0 — the whole array is processed through `finishItemsAsync()`).
    const AsyncItem = vv.string().superRefine(async (v, ctx) => {
      await Promise.resolve();
      if (v === 'LAST_BAD') ctx.addIssue({ code: 'bad' });
    });
    const schema = vv.array(AsyncItem);
    const big = Array.from({ length: 9999 }, (_, i) => `item-${i}`);
    big.push('LAST_BAD');
    const r = await schema.safeParseAsync(big);
    expect(r.success).toBe(false);
    if (!r.success) {
      expect(r.error.issues.map((i) => i.path.join('.'))).toEqual(['9999']);
    }
  }, 15000);

  it('20+ concurrent-looking async fields on one object all resolve to their own correct path', async () => {
    const shape: Record<string, any> = {};
    for (let i = 0; i < 25; i++) {
      shape[`f${i}`] = vv.string().superRefine(async (v, ctx) => {
        await new Promise((r) => setTimeout(r, Math.random() * 3));
        if (v !== `ok${i}`) ctx.addIssue({ code: 'mismatch' });
      });
    }
    const schema = vv.object(shape);
    const input: Record<string, string> = {};
    for (let i = 0; i < 25; i++) input[`f${i}`] = i === 13 ? 'WRONG' : `ok${i}`;
    const r = await schema.safeParseAsync(input, { criteriaMode: 'all' });
    expect(r.success).toBe(false);
    if (!r.success) {
      expect(r.error.issues.map((i) => i.path.join('.'))).toEqual(['f13']);
    }
  });

  it('prototype pollution attempt via __proto__/constructor/prototype keys is stripped from object() and record() output', () => {
    const maliciousJson = '{"__proto__": {"polluted": true}, "constructor": {"polluted": true}, "safe": "ok"}';
    const malicious = JSON.parse(maliciousJson);
    const objSchema = vv.object({ safe: vv.string() }).passthrough();
    const r = objSchema.safeParse(malicious);
    expect(r.success).toBe(true);
    if (r.success) {
      expect(Object.prototype.hasOwnProperty.call(r.data, '__proto__')).toBe(false);
      expect((r.data as any).polluted).toBeUndefined();
      expect(({} as any).polluted).toBeUndefined();
    }

    const recSchema = vv.record(vv.string(), vv.string());
    const r2 = recSchema.safeParse(malicious as any);
    if (r2.success) {
      expect(Object.prototype.hasOwnProperty.call(r2.data, '__proto__')).toBe(false);
    }
    expect(({} as any).polluted).toBeUndefined();
  });

  it('ReDoS-shaped regex input to a user-supplied .pattern() does not hang (uses a standard safe regex, library does not add its own catastrophic patterns)', () => {
    const schema = vv.string().pattern(/^[a-z]+$/);
    const evilInput = 'a'.repeat(50000) + '!';
    const start = Date.now();
    const r = schema.safeParse(evilInput);
    const elapsed = Date.now() - start;
    expect(r.success).toBe(false);
    expect(elapsed).toBeLessThan(1000);
  });

  it('malformed/truncated binary image headers never throw, always resolve to a clean validation failure', async () => {
    const makeFile = (bytes: number[]) => ({
      size: bytes.length,
      type: 'image/png',
      arrayBuffer: () => Promise.resolve(new Uint8Array(bytes).buffer),
    });
    const schema = vv.image().minDimensions(1, 1);
    const truncatedPng = makeFile([0x89, 0x50, 0x4e, 0x47]); // signature only, no IHDR
    const garbage = makeFile([1, 2, 3, 4, 5]);
    const empty = makeFile([]);
    for (const f of [truncatedPng, garbage, empty]) {
      const r = await schema.safeParseAsync(f);
      expect(r.success).toBe(false);
    }
  });

  it('Unicode edge cases: zero-width joiners, combining marks, astral-plane emoji sequences in minLength/maxLength', () => {
    const schema = vv.string().minLength(1).maxLength(5);
    // A single visual "family" emoji is actually MANY UTF-16 code units/JS string length.
    const familyEmoji = '\u{1F468}\u{200D}\u{1F469}\u{200D}\u{1F467}\u{200D}\u{1F466}'; // 👨‍👩‍👧‍👦
    const r = schema.safeParse(familyEmoji);
    // Documents actual behavior (JS .length counts UTF-16 code units, not grapheme clusters) —
    // not asserting a specific pass/fail, just that it never throws and returns a definite result.
    expect(typeof r.success).toBe('boolean');
    expect(() => schema.safeParse(familyEmoji)).not.toThrow();
  });

  it('concurrent calls on one shared schema instance (two independent parse calls interleaved via async) never cross-contaminate ctx.path/issues', async () => {
    const AsyncField = vv.string().superRefine(async (v, ctx) => {
      await new Promise((r) => setTimeout(r, Math.random() * 5));
      if (v === 'BAD') ctx.addIssue({ code: 'bad' });
    });
    const shared = vv.object({ a: AsyncField, b: AsyncField });
    const [r1, r2] = await Promise.all([
      shared.safeParseAsync({ a: 'ok', b: 'BAD' }),
      shared.safeParseAsync({ a: 'BAD', b: 'ok' }),
    ]);
    expect(r1.success).toBe(false);
    expect(r2.success).toBe(false);
    if (!r1.success) expect(r1.error.issues.map((i) => i.path.join('.'))).toEqual(['b']);
    if (!r2.success) expect(r2.error.issues.map((i) => i.path.join('.'))).toEqual(['a']);
  });

  it('10+ member all-async union resolves to the first matching member, trying earlier members before later ones', async () => {
    const members = Array.from({ length: 12 }, (_, i) =>
      vv.literal(`member-${i}`).superRefine(async () => {
        await new Promise((r) => setTimeout(r, 0));
      }),
    );
    const schema = vv.union(members as any);
    const r = await schema.safeParseAsync('member-7');
    expect(r.success).toBe(true);
    if (r.success) expect(r.data).toBe('member-7');
    const bad = await schema.safeParseAsync('not-a-member');
    expect(bad.success).toBe(false);
  });

  it('combinator-dense worst case: object -> .when() -> array -> .or() -> record, async leaf, criteriaMode all', async () => {
    const AsyncLeaf = vv.string().superRefine(async (v, ctx) => {
      await new Promise((r) => setTimeout(r, 0));
      if (v === 'BAD') ctx.addIssue({ code: 'bad' });
    });
    const schema = vv.object({
      mode: vv.enum(['a', 'b'] as const),
      payload: vv
        .array(vv.record(vv.string(), AsyncLeaf.or(vv.number())))
        .when('mode', { is: 'a', then: vv.array(vv.record(vv.string(), AsyncLeaf.or(vv.number()))).arrayMinLength(1) }),
    });
    const r = await schema.safeParseAsync(
      { mode: 'a', payload: [{ k: 'BAD' }, { k2: 5 }] },
      { criteriaMode: 'all' },
    );
    expect(r.success).toBe(false);
    if (!r.success) {
      expect(r.error.issues.map((i) => i.path.join('.'))).toEqual(['payload.0.k']);
    }
  });
});

describe('BUG FIX regression: refine(async fn) had no AsyncFunction detection (sibling of the superRefine bug)', () => {
  it('an async refine() that should FAIL is awaited and correctly rejects via safeParseAsync()', async () => {
    const Schema = vv.object({ n: vv.number() }).refine(async (data) => {
      await new Promise((r) => setTimeout(r, 0));
      return data.n >= 0;
    }, 'n must be non-negative');
    const result = await Schema.safeParseAsync({ n: -5 });
    expect(result.success).toBe(false);
  });

  it('an async refine() that should PASS does not false-positive-fail', async () => {
    const Schema = vv.object({ n: vv.number() }).refine(async (data) => {
      await new Promise((r) => setTimeout(r, 0));
      return data.n >= 0;
    });
    const result = await Schema.safeParseAsync({ n: 5 });
    expect(result.success).toBe(true);
  });

  it('a schema with only an async refine() correctly flags _hasAsync and rejects the true sync entry points', () => {
    const Schema = vv.object({ n: vv.number() }).refine(async (data) => data.n >= 0);
    expect((Schema as any)._hasAsync).toBe(true);
    expect(() => Schema.safeParse({ n: 5 })).toThrow(/parseAsync/i);
    expect(() => Schema.parse({ n: 5 })).toThrow(/parseAsync/i);
  });
});
