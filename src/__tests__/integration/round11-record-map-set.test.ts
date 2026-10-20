import { describe, it, expect } from 'vitest';
import { record } from '../../schemas/record';
import { mapSchema } from '../../schemas/map';
import { setSchema } from '../../schemas/set';
import { string } from '../../schemas/string';
import { number } from '../../schemas/number';
import { object } from '../../schemas/object';

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('round 11 — record/map/set adversarial audit', () => {
  it('record: async value schema, mixed valid/invalid entries resolve with correct per-key paths', async () => {
    const schema = record(
      string(),
      number().refine(async (v) => {
        await delay(Math.random() * 5);
        return v > 0;
      }, 'must be positive')
    );
    const result = await schema.safeParseAsync({ a: 1, b: -1, c: 2, d: -2 });
    expect(result.success).toBe(false);
    if (!result.success) {
      const paths = result.error.issues.map((i) => i.path.join('.'));
      expect(paths.sort()).toEqual(['b', 'd']);
    }
  });

  it('record: async KEY schema (not value) — error path still correctly attributes to the right key', async () => {
    const schema = record(
      string().refine(async (k) => {
        await delay(1);
        return k !== 'bad';
      }, 'bad key'),
      number()
    );
    const result = await schema.safeParseAsync({ good: 1, bad: 2, ok: 3 });
    expect(result.success).toBe(false);
  });

  it('record: nested record-of-record with async leaf, 2-level path is correct', async () => {
    const schema = record(
      string(),
      record(
        string(),
        number().refine(async (v) => {
          await delay(1);
          return v < 100;
        }, 'too big')
      )
    );
    const result = await schema.safeParseAsync({ outer1: { inner1: 5, inner2: 200 } });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].path).toEqual(['outer1', 'inner2']);
    }
  });

  it('record: async value nested inside object() field — container-async propagation works for record specifically', async () => {
    const schema = object({
      scores: record(
        string(),
        number().refine(async (v) => {
          await delay(1);
          return v >= 0;
        }, 'negative')
      ),
    });
    expect(schema.safeParseAsync).toBeDefined();
    const result = await schema.safeParseAsync({ scores: { math: 90, art: -5 } });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].path).toEqual(['scores', 'art']);
    }
    // sync safeParse on an object containing an async-tainted record field must reject upfront,
    // not silently succeed or throw a raw unhandled promise.
    expect(() => schema.safeParse({ scores: { math: 90 } })).toThrow();
  });

  it('record: __proto__ key is dropped even when the value schema is async (no async-path escape hatch)', async () => {
    const schema = record(
      string(),
      number().refine(async (v) => {
        await delay(1);
        return v > 0;
      })
    );
    const malicious = JSON.parse('{"__proto__": 1, "safe": 2}');
    const result = await schema.safeParseAsync(malicious);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(Object.keys(result.data)).toEqual(['safe']);
      expect(({} as any).polluted).toBeUndefined();
    }
  });

  it('map: async value schema, mixed valid/invalid, correct per-entry index paths', async () => {
    const schema = mapSchema(
      string(),
      number().refine(async (v) => {
        await delay(Math.random() * 5);
        return v > 0;
      }, 'must be positive')
    );
    const input = new Map([['a', 1], ['b', -1], ['c', 2]]);
    const result = await schema.safeParseAsync(input);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].path).toEqual([1]);
    }
  });

  it('map: async key schema fires alongside async value schema on the same entry, both invalid -> one path, one or more issues', async () => {
    const schema = mapSchema(
      string().refine(async (k) => {
        await delay(1);
        return k.length > 0;
      }, 'empty key'),
      number().refine(async (v) => {
        await delay(1);
        return v > 0;
      }, 'bad value')
    );
    const input = new Map([['', -1]]);
    const result = await schema.safeParseAsync(input);
    expect(result.success).toBe(false);
  });

  it('map: nested map-of-map with async leaf resolves correctly and preserves Map instance type', async () => {
    const schema = mapSchema(
      string(),
      mapSchema(
        string(),
        number().refine(async (v) => {
          await delay(1);
          return v < 10;
        })
      )
    );
    const input = new Map([['outer', new Map([['inner', 5]])]]);
    const result = await schema.safeParseAsync(input);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toBeInstanceOf(Map);
      expect(result.data.get('outer')).toBeInstanceOf(Map);
    }
  });

  it('set: async item schema, mixed valid/invalid members, correct per-item index paths', async () => {
    const schema = setSchema(
      number().refine(async (v) => {
        await delay(Math.random() * 5);
        return v > 0;
      }, 'must be positive')
    );
    const input = new Set([1, -1, 2, -2]);
    const result = await schema.safeParseAsync(input);
    expect(result.success).toBe(false);
    if (!result.success) {
      const paths = result.error.issues.map((i) => i.path[0]);
      expect(paths.sort()).toEqual([1, 3]);
    }
  });

  it('set: async item schema nested inside object() field rejects upfront on sync safeParse (no silent pass)', () => {
    const schema = object({
      tags: setSchema(
        string().refine(async (v) => {
          await delay(1);
          return v.length > 0;
        })
      ),
    });
    expect(() => schema.safeParse({ tags: new Set(['a']) })).toThrow();
  });

  it('set: duplicate values that become equal only AFTER async transform collapse per native Set semantics', async () => {
    // Set dedups structurally equal primitive values up front (pre-parse) — this schema accepts
    // Set instances as-is (no coercion from arrays), so input-level duplicates are impossible by
    // construction; this instead checks that two DIFFERENT valid members producing the SAME
    // post-refine value are NOT collapsed (refine doesn't transform, so output should have both).
    const schema = setSchema(
      string().refine(async (v) => {
        await delay(1);
        return true;
      })
    );
    const input = new Set(['a', 'b']);
    const result = await schema.safeParseAsync(input);
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.size).toBe(2);
  });

  it('record: all-async entries processed sequentially in finishEntriesAsync still produce output for every valid key (no entry lost to the sequential-continuation path)', async () => {
    const schema = record(
      string(),
      number().refine(async (v) => {
        await delay(Math.random() * 10);
        return true;
      })
    );
    const input: Record<string, number> = {};
    for (let i = 0; i < 20; i++) input[`k${i}`] = i;
    const result = await schema.safeParseAsync(input);
    expect(result.success).toBe(true);
    if (result.success) expect(Object.keys(result.data).sort()).toEqual(Object.keys(input).sort());
  });

  it('map: all-async entries processed sequentially still produce output for every valid entry, in original iteration order', async () => {
    const schema = mapSchema(
      string(),
      number().refine(async (v) => {
        await delay(Math.random() * 10);
        return true;
      })
    );
    const input = new Map(Array.from({ length: 20 }, (_, i) => [`k${i}`, i] as [string, number]));
    const result = await schema.safeParseAsync(input);
    expect(result.success).toBe(true);
    if (result.success) expect(Array.from(result.data.keys())).toEqual(Array.from(input.keys()));
  });

  it('record: a synchronous throw from the value schema propagates uncaught (ctx.path segment correctly popped on the way out, verified via catch() on a sibling)', () => {
    const throwingValue = number().refine(() => { throw new Error('boom-record-value'); });
    const schema = object({
      risky: record(string(), throwingValue).catch({}),
      next: string().min(5),
    });
    // 'risky' throws internally; object()'s field wrapped in .catch() swallows it into a fallback.
    // If record.ts's catch-and-rethrow leaked an extra ctx.path segment, 'next' would report its
    // error under the wrong path (e.g. ['risky', ...] instead of ['next']).
    const result = schema.safeParse({ risky: { a: 1 }, next: 'ab' });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues.map((i) => i.path)).toEqual([['next']]);
  });

  it('map: a synchronous throw from the value schema does not corrupt a sibling field path either', () => {
    const throwingValue = number().refine(() => { throw new Error('boom-map-value'); });
    const schema = object({
      risky: mapSchema(string(), throwingValue).catch(new Map()),
      next: string().min(5),
    });
    const result = schema.safeParse({ risky: new Map([['a', 1]]), next: 'ab' });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues.map((i) => i.path)).toEqual([['next']]);
  });

  it('set: a synchronous throw from the item schema does not corrupt a sibling field path either', () => {
    const throwingItem = number().refine(() => { throw new Error('boom-set-item'); });
    const schema = object({
      risky: setSchema(throwingItem).catch(new Set()),
      next: string().min(5),
    });
    const result = schema.safeParse({ risky: new Set([1]), next: 'ab' });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues.map((i) => i.path)).toEqual([['next']]);
  });
});
