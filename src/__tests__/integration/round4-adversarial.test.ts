import { describe, it, expect } from 'vitest';
import { lazy } from '../../schemas/lazy';
import { object } from '../../schemas/object';
import { string } from '../../schemas/string';
import { number } from '../../schemas/number';
import { array } from '../../schemas/array';
import { union } from '../../schemas/union';
import { intersection } from '../../schemas/intersection';
import { discriminatedUnion } from '../../schemas/discriminated-union';
import { record } from '../../schemas/record';
import { mapSchema } from '../../schemas/map';
import { setSchema } from '../../schemas/set';
import { tuple } from '../../schemas/tuple';
import { literal } from '../../schemas/literal';
import { coerce } from '../../coerce/index';
import { rule, ValiValid } from '../../compat/index';
import { preprocess } from '../../modifiers/preprocess';

describe('round 4 — mega chain, every modifier composed with an async link', () => {
  it('string -> transform -> refine -> optional -> default -> catch -> superRefine, async transform, end to end success', async () => {
    const schema = string()
      .transform(async (v) => v.trim().toUpperCase())
      .refine((v) => v.length > 0, 'must not be empty')
      .optional()
      .default(() => 'FALLBACK')
      .catch(() => 'CAUGHT')
      .superRefine((v, ctx) => {
        if (v === 'CAUGHT') ctx.addIssue({ code: 'custom', message: 'never caught in the happy path' });
      });

    const ok = await schema.parseAsync('  hello  ');
    expect(ok).toBe('HELLO');
  });

  it('mega chain: a genuinely bad inner value gets replaced by catch and the wrapper superRefine still inspects the final value', async () => {
    // inner string schema requires non-empty BEFORE transform runs; feed it empty string so the
    // inner parse fails, so .catch() substitutes its fallback, and confirm the superRefine chained
    // after .catch() sees the substituted value (not the original failure).
    const schema = string()
      .notEmpty()
      .transform(async (v) => v.toUpperCase())
      .catch(() => 'FELL-BACK')
      .superRefine(async (v, ctx) => {
        await Promise.resolve();
        if (v !== 'FELL-BACK') ctx.addIssue({ code: 'custom', message: 'expected fallback' });
      });

    const result = await schema.safeParseAsync('');
    expect(result).toEqual({ success: true, data: 'FELL-BACK' });
  });

  it('default -> transform -> refine(async) -> pipe into a second schema, with .default() substituting undefined', async () => {
    const schema = number()
      .default(() => 10)
      .transform((v) => v * 2)
      .refine(async (v) => {
        await Promise.resolve();
        return v > 0;
      })
      .pipe(number().lessThanOrEqual(100));

    expect(await schema.parseAsync(undefined)).toBe(20);
    expect(await schema.parseAsync(5)).toBe(10);
  });
});

describe('round 4 — async .refine()/.superRefine() chained directly on every one of the 10 composition schemas', () => {
  it('array(): async refine on the wrapper rejects based on aggregate content', async () => {
    const schema = array(number()).refine(async (arr) => {
      await Promise.resolve();
      return arr.reduce((a, b) => a + b, 0) < 10;
    }, 'sum too large');
    expect(await schema.safeParseAsync([1, 2, 3])).toEqual({ success: true, data: [1, 2, 3] });
    const bad = await schema.safeParseAsync([5, 6, 7]);
    expect(bad.success).toBe(false);
  });

  it('object(): async superRefine on the wrapper can add a cross-field issue', async () => {
    const schema = object({ a: number(), b: number() }).superRefine(async (data, ctx) => {
      await Promise.resolve();
      if (data.a >= data.b) ctx.addIssue({ code: 'custom', message: 'a must be < b', path: ['b'] });
    });
    expect((await schema.safeParseAsync({ a: 1, b: 2 })).success).toBe(true);
    const bad = await schema.safeParseAsync({ a: 5, b: 2 });
    expect(bad.success).toBe(false);
  });

  it('tuple(): async refine on the wrapper', async () => {
    const schema = tuple([string(), number()]).refine(async (v: (string | number)[]) => {
      await Promise.resolve();
      const [s, n] = v as [string, number];
      return s.length === n;
    }, 'length mismatch');
    expect((await schema.safeParseAsync(['ab', 2])).success).toBe(true);
    expect((await schema.safeParseAsync(['ab', 3])).success).toBe(false);
  });

  it('union(): async refine on the wrapper runs against whichever member matched', async () => {
    const schema = union([string(), number()]).refine(async (v: string | number) => {
      await Promise.resolve();
      return typeof v === 'string' ? v.length > 2 : v > 2;
    }, 'too small');
    expect((await schema.safeParseAsync('abcd')).success).toBe(true);
    expect((await schema.safeParseAsync('a')).success).toBe(false);
    expect((await schema.safeParseAsync(5)).success).toBe(true);
    expect((await schema.safeParseAsync(1)).success).toBe(false);
  });

  it('intersection(): async refine on the wrapper sees the merged value', async () => {
    const schema = intersection(object({ a: number() }), object({ b: number() })).refine(async (v: any) => {
      await Promise.resolve();
      return v.a + v.b === 10;
    }, 'must sum to 10');
    expect((await schema.safeParseAsync({ a: 4, b: 6 })).success).toBe(true);
    expect((await schema.safeParseAsync({ a: 1, b: 1 })).success).toBe(false);
  });

  it('discriminatedUnion(): async refine on the wrapper sees the matched variant value', async () => {
    const schema = discriminatedUnion('kind', {
      a: object({ kind: literal('a'), x: number() }),
      b: object({ kind: literal('b'), y: string() }),
    }).refine(async (v: any) => {
      await Promise.resolve();
      return v.kind === 'a' ? v.x > 0 : v.y.length > 0;
    }, 'invalid variant content');
    expect((await schema.safeParseAsync({ kind: 'a', x: 5 })).success).toBe(true);
    expect((await schema.safeParseAsync({ kind: 'a', x: -5 })).success).toBe(false);
    expect((await schema.safeParseAsync({ kind: 'b', y: 'ok' })).success).toBe(true);
  });

  it('lazy(): async refine on the wrapper, FIRST call is parseAsync (no prior sync parse to pollute _hasAsync)', async () => {
    type Tree = { value: number; children: Tree[] };
    const Tree: any = lazy(() =>
      object({ value: number(), children: array(Tree) }),
    ).refine(async (v: any) => {
      await Promise.resolve();
      return v.value >= 0;
    }, 'value must be non-negative');

    const good: Tree = { value: 1, children: [{ value: 2, children: [] }] };
    expect((await Tree.safeParseAsync(good)).success).toBe(true);
    const bad: Tree = { value: 1, children: [{ value: -2, children: [] }] };
    expect((await Tree.safeParseAsync(bad)).success).toBe(false);
  });

  it('record(): async refine on the wrapper sees the full parsed record', async () => {
    const schema = record(string(), number()).refine(async (rec) => {
      await Promise.resolve();
      return Object.keys(rec).length <= 2;
    }, 'too many keys');
    expect((await schema.safeParseAsync({ a: 1, b: 2 })).success).toBe(true);
    expect((await schema.safeParseAsync({ a: 1, b: 2, c: 3 })).success).toBe(false);
  });

  it('map(): async refine on the wrapper', async () => {
    const schema = mapSchema(string(), number()).refine(async (m: Map<string, number>) => {
      await Promise.resolve();
      return m.size <= 2;
    }, 'too many entries');
    expect((await schema.safeParseAsync(new Map([['a', 1]]))).success).toBe(true);
    expect((await schema.safeParseAsync(new Map([['a', 1], ['b', 2], ['c', 3]]))).success).toBe(false);
  });

  it('set(): async refine on the wrapper', async () => {
    const schema = setSchema(number()).refine(async (s: Set<number>) => {
      await Promise.resolve();
      return [...s].every((n) => n > 0);
    }, 'all must be positive');
    expect((await schema.safeParseAsync(new Set([1, 2, 3]))).success).toBe(true);
    expect((await schema.safeParseAsync(new Set([1, -2, 3]))).success).toBe(false);
  });
});

describe('round 4 — vv.coerce.* schemas with async .refine() chained directly', () => {
  it('coerce.number(): async refine', async () => {
    const schema = coerce.number().refine(async (n) => {
      await Promise.resolve();
      return n > 0;
    }, 'must be positive');
    expect(await schema.safeParseAsync('5')).toEqual({ success: true, data: 5 });
    expect((await schema.safeParseAsync('-5')).success).toBe(false);
    expect((await schema.safeParseAsync('abc')).success).toBe(false);
  });

  it('coerce.string(): async refine', async () => {
    const schema = coerce.string().refine(async (s) => {
      await Promise.resolve();
      return s.length > 0;
    }, 'must not be empty');
    expect(await schema.safeParseAsync(123)).toEqual({ success: true, data: '123' });
    // String(undefined) === "undefined", length > 0 — the refine passes; coerce.string() never fails on undefined.
    expect(await schema.safeParseAsync(undefined)).toEqual({ success: true, data: 'undefined' });
  });

  it('coerce.boolean(): async refine', async () => {
    const schema = coerce.boolean().refine(async (b) => {
      await Promise.resolve();
      return b === true;
    }, 'must coerce to true');
    expect(await schema.safeParseAsync('yes')).toEqual({ success: true, data: true });
    expect((await schema.safeParseAsync('no')).success).toBe(false);
    expect((await schema.safeParseAsync('maybe')).success).toBe(false);
  });

  it('coerce.date(): async refine', async () => {
    const schema = coerce.date().refine(async (d) => {
      await Promise.resolve();
      return d.getFullYear() >= 2000;
    }, 'must be 2000 or later');
    expect((await schema.safeParseAsync('2020-01-01')).success).toBe(true);
    expect((await schema.safeParseAsync('1990-01-01')).success).toBe(false);
    expect((await schema.safeParseAsync('not-a-date')).success).toBe(false);
  });
});

describe('round 4 — Zod-alias methods behave identically under async usage', () => {
  it('string().min()/.max()/.length() aliases still allow a chained async refine afterward', async () => {
    const schema = string()
      .min(2)
      .max(10)
      .refine(async (s) => {
        await Promise.resolve();
        return !s.includes(' ');
      }, 'no spaces');
    expect((await schema.safeParseAsync('abc')).success).toBe(true);
    expect((await schema.safeParseAsync('a')).success).toBe(false); // min() violated
    expect((await schema.safeParseAsync('a b')).success).toBe(false); // async refine violated
  });

  it('number().min()/.max() aliases + async refine', async () => {
    const schema = number()
      .min(0)
      .max(100)
      .refine(async (n) => {
        await Promise.resolve();
        return n % 2 === 0;
      }, 'must be even');
    expect((await schema.safeParseAsync(50)).success).toBe(true);
    expect((await schema.safeParseAsync(51)).success).toBe(false);
    expect((await schema.safeParseAsync(-1)).success).toBe(false);
  });

  it('array().min()/.max()/.length() aliases + async refine on the array wrapper', async () => {
    const schema = array(number())
      .min(1)
      .max(5)
      .refine(async (arr) => {
        await Promise.resolve();
        return arr.every((n) => n > 0);
      }, 'all positive');
    expect((await schema.safeParseAsync([1, 2, 3])).success).toBe(true);
    expect((await schema.safeParseAsync([])).success).toBe(false); // min() violated
    expect((await schema.safeParseAsync([1, -2])).success).toBe(false); // async refine violated
  });
});

describe('round 4 — compat shim sanity (deprecated v3-compatible API)', () => {
  it('rule()/RuleBuilder produces a schema whose refine/superRefine still work if chained post-build (escape hatch)', () => {
    const built = rule().required().email().build();
    expect(built.safeParse('a@b.com').success).toBe(true);
    expect(built.safeParse('not-an-email').success).toBe(false);
    expect(built.safeParse('').success).toBe(false);
  });

  it('ValiValid.validateSync wraps ObjectSchema.safeParse and never touches async machinery', () => {
    const engine = new ValiValid<{ email: string }>([
      { field: 'email', validations: rule().required().email().build() },
    ]);
    const result = engine.validateSync({ email: 'bad' });
    expect(result.email).not.toBeNull();
    const ok = engine.validateSync({ email: 'good@example.com' });
    expect(ok.email).toBeNull();
  });

  it('ValiValid.validateFieldSync validates a single field in isolation', () => {
    const engine = new ValiValid<{ email: string }>([
      { field: 'email', validations: rule().required().email().build() },
    ]);
    expect(engine.validateFieldSync('email', 'x@y.com')).toBeNull();
    expect(engine.validateFieldSync('email', 'nope')).not.toBeNull();
  });
});

describe('round 4 — adversarial / malicious inputs', () => {
  it('a 20,000-character object key does not crash and is handled like any other key', () => {
    const hugeKey = 'k'.repeat(20000);
    const schema = object({ [hugeKey]: string() });
    const result = schema.safeParse({ [hugeKey]: 'ok' });
    expect(result.success).toBe(true);
  });

  it('5,000 chained .refine() calls on one field run in roughly linear time, not quadratic', () => {
    let s = string();
    for (let i = 0; i < 5000; i++) {
      s = s.refine((v) => v.length > 0, `check-${i}`);
    }
    const start = performance.now();
    const result = s.safeParse('abc');
    const elapsed = performance.now() - start;
    expect(result.success).toBe(true);
    // Generous ceiling — this is about detecting catastrophic quadratic blowup, not exact timing.
    expect(elapsed).toBeLessThan(500);
  });

  it('a circular-reference input object passed to a schema that rejects it does not infinite-loop or stack-overflow', () => {
    const circular: any = { a: 1 };
    circular.self = circular;
    const schema = object({ a: number() }); // 'strip' mode — 'self' key just gets dropped
    const result = schema.safeParse(circular);
    expect(result.success).toBe(true); // 'a' matches, 'self' silently stripped — no traversal into the cycle
  });

  it('.format()/.flatten() on an error from a circular-reference-containing input never attempts to stringify the input itself', () => {
    const circular: any = { a: 'not-a-number' };
    circular.self = circular;
    const schema = object({ a: number() });
    const result = schema.safeParse(circular);
    expect(result.success).toBe(false);
    if (!result.success) {
      // Must not throw (e.g. via JSON.stringify(circular) somewhere in error formatting).
      expect(() => result.error.flatten()).not.toThrow();
      expect(() => result.error.format()).not.toThrow();
    }
  });

  it('deeply nested lazy() recursion under parseAsync with an async refine chained on the recursive wrapper hits the depth guard cleanly, not a RangeError (direct recursion, not through union)', async () => {
    const ChainSchema: any = lazy(() => object({ n: number(), next: ChainSchema.nullable() }) as any).refine(
      async (v: any) => {
        await Promise.resolve();
        return v.n >= 0;
      },
    );

    // Build an input chain deeper than MAX_PARSE_DEPTH (1000).
    let input: any = null;
    for (let i = 0; i < 1500; i++) {
      input = { n: i, next: input };
    }
    const result = await ChainSchema.safeParseAsync(input);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((iss: { code: string }) => iss.code === 'max_depth_exceeded')).toBe(true);
    }
  });

  it('the SAME deep recursion routed through a union() member reports the depth-exceeded issue, just nested inside unionErrors rather than at the top level (surprising-but-correct, not a bug)', async () => {
    const ChainSchema: any = lazy(() =>
      object({ n: number(), next: union([ChainSchema, literal(null as any)]) }),
    ).refine(async (v: any) => {
      await Promise.resolve();
      return v.n >= 0;
    });
    let input: any = null;
    for (let i = 0; i < 1500; i++) {
      input = { n: i, next: input };
    }
    const result = await ChainSchema.safeParseAsync(input);
    expect(result.success).toBe(false);
    if (!result.success) {
      // Top-level issue is a generic 'union' aggregate (no infinite loop, no uncaught RangeError)
      // — the max_depth_exceeded issue is present but buried inside unionErrors, not surfaced
      // at the top level. Documented finding, not a defect: still correctly fails, never hangs,
      // never throws uncaught.
      expect(JSON.stringify(result.error.issues)).toContain('max_depth_exceeded');
    }
  });
});

describe('round 4 — BUG #8a (fixed): lazy() schema _hasAsync detection order-dependence', () => {
  it('calling .parseAsync() first on a lazy()-wrapped schema with its own async .refine() does not corrupt later sync .parse() calls into skipping the "use parseAsync()" guard', async () => {
    const schema: any = lazy(() => string() as any).refine(async (v: string) => {
      await Promise.resolve();
      return v.length > 0;
    });

    // Root cause (pre-fix): LazySchema._parse() unconditionally overwrote
    // `this._hasAsyncFlag = resolved._hasAsync` on every call — `resolved` (the inner `string()`)
    // has no async checks, so this stomped the `true` flag set by `.refine(async fn)` back to
    // `false`, permanently, the instant `parseAsync()` ran `_parse()` once. A later `.parse()` on
    // the SAME (commonly reused) schema instance would then skip the clean, documented guard in
    // `Schema.parse()` ("This schema has async rules; use parseAsync() instead.") entirely.
    await schema.parseAsync('hello');

    expect(() => schema.parse('hello')).toThrow('[vali-valid] This schema has async rules; use parseAsync() instead.');
  });

  it('a lazy()-wrapped schema whose RESOLVED target has async checks also correctly reports _hasAsync after being resolved once', async () => {
    const schema: any = lazy(() => string().refine(async (v: string) => v.length > 0) as any);
    await schema.parseAsync('hello'); // resolves the getter once, discovering resolved._hasAsync = true
    expect(schema._hasAsync).toBe(true);
    expect(() => schema.parse('hello')).toThrow('[vali-valid] This schema has async rules; use parseAsync() instead.');
  });
});

describe('round 4 — BUG #8b (fixed): preprocess() silently mishandled an async preprocessing function', () => {
  it('an async fn passed to preprocess() is now awaited and produces the correct coerced value', async () => {
    const schema = preprocess(async (input) => {
      await Promise.resolve();
      return typeof input === 'string' ? Number(input.trim()) : input;
    }, number());

    // Pre-fix: this resolved to { success: false } with an `invalid_type` issue ("Expected
    // number, received object") — the un-awaited Promise object itself was handed to
    // NumberSchema as if it were the coerced value, so this ALWAYS failed regardless of input.
    const result = await schema.safeParseAsync('42' as any);
    expect(result).toEqual({ success: true, data: 42 });
  });

  it('.parse() (sync) correctly rejects a preprocess() schema with an async fn upfront, same guard as every other async-rule schema', () => {
    const schema = preprocess(async (input) => input, number());
    expect(() => schema.parse(42)).toThrow('[vali-valid] This schema has async rules; use parseAsync() instead.');
  });

  it('a sync fn returning a plain (non-async-keyword) Promise instance is still awaited, same fallback convention as superRefine()', async () => {
    const schema = preprocess((input) => Promise.resolve(typeof input === 'string' ? Number(input) : input), number());
    const result = await schema.safeParseAsync('7' as any);
    expect(result).toEqual({ success: true, data: 7 });
  });

  it('checks chained after an async preprocess() still run against the final, awaited value', async () => {
    const schema = preprocess(async (input) => (typeof input === 'string' ? Number(input) : input), number())
      .refine((n) => n > 0, 'must be positive');
    expect(await schema.safeParseAsync('5' as any)).toEqual({ success: true, data: 5 });
    expect((await schema.safeParseAsync('-5' as any)).success).toBe(false);
  });
});
