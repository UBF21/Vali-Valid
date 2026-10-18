import { describe, it, expect } from 'vitest';
import { object } from '../schemas/object';
import { array } from '../schemas/array';
import { setSchema } from '../schemas/set';
import { mapSchema } from '../schemas/map';
import { record } from '../schemas/record';
import { tuple } from '../schemas/tuple';
import { union } from '../schemas/union';
import { intersection } from '../schemas/intersection';
import { discriminatedUnion } from '../schemas/discriminated-union';
import { lazy } from '../schemas/lazy';
import { enumSchema } from '../schemas/enum';
import { nativeEnum } from '../schemas/native-enum';
import { literal } from '../schemas/literal';
import { string } from '../schemas/string';
import { number } from '../schemas/number';
import { boolean } from '../schemas/boolean';
import { date } from '../schemas/date';
import { coerce } from '../coerce/index';
import { Schema } from '../core/schema';
import { createCatchSchema } from '../modifiers/catch';
import { registerValidator, registerValidatorAsync } from '../registry/index';
import { addLocale, extendLocale, detectLocale } from '../i18n/index';
import { validateDataURI } from '../validators/string';

// ── Fix 1: .refine()/.superRefine() silent no-op on ~15 of 17 schema classes ──────────────────

describe('post-ship audit fix 1 — refine()/superRefine() must actually run', () => {
  it('ObjectSchema.superRefine() flags a cross-field mismatch (was silently passing before the fix)', () => {
    const S = object({ a: string(), b: string() }).superRefine((v, ctx) => {
      if (v.a !== v.b) ctx.addIssue({ code: 'custom', message: 'mismatch', path: ['b'] });
    });
    expect(S.safeParse({ a: 'x', b: 'x' })).toEqual({ success: true, data: { a: 'x', b: 'x' } });
    const result = S.safeParse({ a: 'x', b: 'y' });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0].message).toBe('mismatch');
  });

  it('ArraySchema.refine() runs against the composed array (also verifies the hand-rolled check loop was replaced)', () => {
    const S = array(number()).refine((arr) => arr.reduce((a, b) => a + b, 0) <= 10, 'sum too large');
    expect(S.safeParse([1, 2, 3]).success).toBe(true);
    expect(S.safeParse([5, 6]).success).toBe(false);
  });

  it('ArraySchema honors criteriaMode "firstError" for its own checks (hand-rolled loop regression guard)', () => {
    const S = array(number())
      .refine(() => false, 'first')
      .refine(() => false, 'second');
    const result = S.safeParse([1], { criteriaMode: 'firstError' });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues).toHaveLength(1);
  });

  it('UnionSchema.superRefine() runs against whichever member matched', () => {
    const S = union([string(), number()]).superRefine((v, ctx) => {
      if (v === 'blocked') ctx.addIssue({ code: 'blocked', message: 'blocked value' });
    });
    expect(S.safeParse(5).success).toBe(true);
    expect(S.safeParse('blocked').success).toBe(false);
  });

  it('coerce.date().refine() actually runs (repro from the brief)', () => {
    const S = coerce.date().refine((d) => d.getFullYear() >= 2024, 'too old');
    const result = S.safeParse('2000-01-01');
    expect(result.success).toBe(false);
  });

  it('coerce.number().refine() actually runs', () => {
    const S = coerce.number().refine((n) => n > 0, 'must be positive');
    expect(S.safeParse('-5').success).toBe(false);
    expect(S.safeParse('5')).toEqual({ success: true, data: 5 });
  });

  it('SetSchema.refine() runs against the composed Set', () => {
    const S = setSchema(number()).refine((s) => s.size <= 2, 'too many');
    expect(S.safeParse(new Set([1, 2])).success).toBe(true);
    expect(S.safeParse(new Set([1, 2, 3])).success).toBe(false);
  });

  it('MapSchema.refine() runs against the composed Map', () => {
    const S = mapSchema(string(), number()).refine((m) => m.size > 0, 'must not be empty');
    expect(S.safeParse(new Map()).success).toBe(false);
  });

  it('RecordSchema.refine() runs against the composed record', () => {
    const S = record(string(), number()).refine((r) => Object.keys(r).length <= 1, 'too many keys');
    expect(S.safeParse({ a: 1, b: 2 }).success).toBe(false);
  });

  it('TupleSchema.refine() runs against the composed tuple', () => {
    const S = tuple([number(), number()]).refine(([a, b]) => a < b, 'first must be smaller');
    expect(S.safeParse([2, 1]).success).toBe(false);
    expect(S.safeParse([1, 2]).success).toBe(true);
  });

  it('IntersectionSchema.refine() runs against the merged value', () => {
    const S = intersection(object({ a: string() }), object({ b: number() })).refine((v) => v.b > 0, 'b must be positive');
    expect(S.safeParse({ a: 'x', b: -1 }).success).toBe(false);
  });

  it('DiscriminatedUnionSchema.refine() runs against the matched variant value', () => {
    const S = discriminatedUnion('type', { click: object({ x: number() }) }).refine((v) => v.x > 0, 'x must be positive');
    expect(S.safeParse({ type: 'click', x: -1 }).success).toBe(false);
    expect(S.safeParse({ type: 'click', x: 1 }).success).toBe(true);
  });

  it('LazySchema.refine() runs on a recursive schema', () => {
    type Node = { value: number; next?: Node };
    const NodeSchema: Schema<Node> = object({
      value: number(),
      next: lazy(() => NodeSchema).optional() as any,
    }).refine((v: any) => v.value >= 0, 'value must be non-negative') as any;
    const wrapped = lazy(() => NodeSchema).refine((v: any) => v.value !== 13, 'unlucky') as any;
    expect(wrapped.safeParse({ value: 1 }).success).toBe(true);
    expect(wrapped.safeParse({ value: 13 }).success).toBe(false);
  });

  it('EnumSchema.refine() actually runs', () => {
    const S = enumSchema(['a', 'b', 'c'] as const).refine((v) => v !== 'b', 'b is reserved');
    expect(S.safeParse('a').success).toBe(true);
    expect(S.safeParse('b').success).toBe(false);
  });

  it('NativeEnumSchema.refine() actually runs', () => {
    enum Color { Red = 'red', Blue = 'blue' }
    const S = nativeEnum(Color).refine((v) => v !== Color.Blue, 'blue is reserved');
    expect(S.safeParse('red').success).toBe(true);
    expect(S.safeParse('blue').success).toBe(false);
  });

  it('LiteralSchema.refine() actually runs', () => {
    const S = literal('ok').refine(() => false, 'always fails');
    expect(S.safeParse('ok').success).toBe(false);
  });

  it('coerce.string()/coerce.boolean().refine() actually run', () => {
    expect(coerce.string().refine((s) => s.length > 0, 'empty').safeParse('').success).toBe(false);
    expect(coerce.boolean().refine((b) => b === true, 'must be true').safeParse('false').success).toBe(false);
  });

  // Regression guard — confirm the already-working leaf schemas weren't broken by this change.
  it('regression: string()/number() refine() still works (leaf schemas untouched)', () => {
    expect(string().refine((v) => v.length > 2, 'too short').safeParse('ab').success).toBe(false);
    expect(string().refine((v) => v.length > 2, 'too short').safeParse('abc').success).toBe(true);
    expect(number().refine((v) => v > 0, 'must be positive').safeParse(-1).success).toBe(false);
    expect(number().refine((v) => v > 0, 'must be positive').safeParse(1).success).toBe(true);
  });
});

// ── Fix 2: DiscriminatedUnionSchema __proto__ key crash ───────────────────────────────────────

describe('post-ship audit fix 2 — discriminatedUnion() proto-key guard', () => {
  it('safeParse with discriminator "__proto__" returns success:false instead of throwing', () => {
    const S = discriminatedUnion('type', { click: object({ x: number() }) });
    expect(() => S.safeParse({ type: '__proto__' })).not.toThrow();
    const result = S.safeParse({ type: '__proto__' });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0].code).toBe('invalid_discriminator');
  });

  it('safeParse with discriminator "constructor" also returns success:false instead of throwing', () => {
    const S = discriminatedUnion('type', { click: object({ x: number() }) });
    const result = S.safeParse({ type: 'constructor' });
    expect(result.success).toBe(false);
  });
});

// ── Fix 3: recursive lazy() crashes with uncaught RangeError on deep nesting ──────────────────

describe('post-ship audit fix 3 — lazy() depth guard + RangeError safety net', () => {
  type LinkedNode = { value: number; next?: LinkedNode };

  function buildLinkedListSchema(): Schema<LinkedNode> {
    const NodeSchema: any = object({
      value: number(),
      next: lazy(() => NodeSchema).optional(),
    });
    return NodeSchema;
  }

  function buildDeepList(depth: number): LinkedNode {
    let node: LinkedNode = { value: 0 };
    for (let i = 0; i < depth; i++) node = { value: i, next: node };
    return node;
  }

  it('deeply nested lazy() input returns a sane invalid result, not an uncaught exception', () => {
    const S = buildLinkedListSchema();
    const deepInput = buildDeepList(5000);
    let result: ReturnType<typeof S.safeParse> | undefined;
    expect(() => { result = S.safeParse(deepInput); }).not.toThrow();
    expect(result!.success).toBe(false);
  });

  it('try/catch safety net converts a raw RangeError thrown mid-parse into {success:false}', () => {
    // Bypasses the depth-counter guard entirely (no lazy() involved) to exercise the safety net
    // in Schema.parse()/safeParse() on its own.
    class BoomSchema extends Schema<never> {
      _parse(): never {
        throw new RangeError('Maximum call stack size exceeded');
      }
    }
    const s = new BoomSchema();
    expect(() => s.safeParse('x')).not.toThrow();
    const result = s.safeParse('x');
    expect(result.success).toBe(false);
  });
});

// ── Fix 4: catch() broken for async inner schemas ─────────────────────────────────────────────

describe('post-ship audit fix 4 — catch() with an async inner schema', () => {
  it('safeParseAsync() returns the fallback (not {success:false, issues:[]}) when the async inner check fails', async () => {
    registerValidatorAsync('PostShipFix4AlwaysFail', { asyncFn: async () => false });
    const CatchSchemaClass = createCatchSchema(Schema);
    const inner = string().check('PostShipFix4AlwaysFail') as any;
    const wrapped = new CatchSchemaClass(inner, 'fallback') as any;
    const result = await wrapped.safeParseAsync('anything');
    expect(result).toEqual({ success: true, data: 'fallback' });
  });
});

// ── Fix 5: .check() registry escape hatch only wired on string/number ────────────────────────

describe('post-ship audit fix 5 — .check() now available on every schema', () => {
  it('.check() works on date() after this move to the base class', () => {
    registerValidator('PostShipFix5NotWeekend', { fn: (v: unknown) => (v as Date).getDay() !== 0 && (v as Date).getDay() !== 6 });
    const S = date().check('PostShipFix5NotWeekend');
    const sunday = new Date('2026-10-18T12:00:00Z'); // a Sunday
    const monday = new Date('2026-10-19T12:00:00Z');
    expect(S.safeParse(sunday).success).toBe(false);
    expect(S.safeParse(monday).success).toBe(true);
  });

  it('.check() on an unregistered name still throws a clear error for a non-string/number schema', () => {
    expect(() => boolean().check('NotRegisteredAtAll')).toThrow(/Unknown validator/);
  });
});

// ── Fix 6: addLocale()/extendLocale() missing the UNSAFE_KEYS guard ───────────────────────────

describe('post-ship audit fix 6 — addLocale()/extendLocale() reject unsafe locale codes', () => {
  it('addLocale("__proto__", ...) throws instead of polluting the prototype', () => {
    expect(() => addLocale('__proto__', { required: 'pwned' })).toThrow();
    expect(({} as any).required).toBeUndefined();
  });

  it('extendLocale("constructor", ...) throws instead of silently succeeding', () => {
    expect(() => extendLocale('constructor', { required: 'pwned' })).toThrow();
  });
});

// ── Fix 7: dataURI regex allows unbounded-size payload scan ───────────────────────────────────

describe('post-ship audit fix 7 — validateDataURI bails on oversized input before the regex runs', () => {
  it('rejects a data URI far larger than the new cap without hanging', () => {
    const huge = 'data:image/png;base64,' + 'A'.repeat(400_000);
    expect(validateDataURI(huge)).toBe(false);
  });

  it('still accepts a normal, small data URI', () => {
    expect(validateDataURI('data:image/png;base64,iVBORw0KGgo=')).toBe(true);
  });
});

// ── Fix 8: detectLocale() dead branch ──────────────────────────────────────────────────────────

describe('post-ship audit fix 8 — detectLocale() simplified', () => {
  it('still resolves known/unknown base languages correctly after removing the dead branch', () => {
    expect(detectLocale('en-US')).toBe('en');
    expect(detectLocale('zz-ZZ')).toBe('en');
  });
});
