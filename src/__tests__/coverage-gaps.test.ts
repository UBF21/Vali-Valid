import { describe, it, expect } from 'vitest';
import { string } from '../schemas/string';
import { number } from '../schemas/number';
import { array } from '../schemas/array';
import { tuple } from '../schemas/tuple';
import { record } from '../schemas/record';
import { setSchema } from '../schemas/set';
import { mapSchema } from '../schemas/map';
import { object } from '../schemas/object';
import { intersection } from '../schemas/intersection';
import { nativeEnum } from '../schemas/native-enum';
import { discriminatedUnion } from '../schemas/discriminated-union';
import { literal } from '../schemas/literal';
import { lazy } from '../schemas/lazy';
import { coerce } from '../coerce/index';
import { ValiValidError } from '../core/error';
import { runChecks, runChecksAsync } from '../core/run-checks';
import type { ParseContext } from '../core/context';
import { createRootContext } from '../core/context';
import { registerValidatorAsync } from '../registry/index';
import { FormController } from '../form/index';

describe('ArraySchema — remaining container-level checks', () => {
  it('arrayExactLength()/arrayContains()/arrayMaxLength()', () => {
    expect(array(number()).arrayExactLength(2).safeParse([1, 2])).toEqual({ success: true, data: [1, 2] });
    expect(array(number()).arrayExactLength(2).safeParse([1]).success).toBe(false);
    expect(array(number()).arrayContains(2).safeParse([1, 2])).toEqual({ success: true, data: [1, 2] });
    expect(array(number()).arrayContains(5).safeParse([1, 2]).success).toBe(false);
    expect(array(number()).arrayMaxLength(2).safeParse([1, 2])).toEqual({ success: true, data: [1, 2] });
    expect(array(number()).arrayMaxLength(2).safeParse([1, 2, 3]).success).toBe(false);
  });
});

describe('TupleSchema — type rejection and rest elements', () => {
  it('rejects non-array input', () => {
    const result = tuple([string(), number()]).safeParse('nope');
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0].code).toBe('invalid_type');
  });

  it('supports a rest schema for variadic trailing items', () => {
    const S = tuple([string()], number());
    expect(S.safeParse(['x', 1, 2, 3])).toEqual({ success: true, data: ['x', 1, 2, 3] });
    expect(S.safeParse(['x', 1, 'bad']).success).toBe(false);
  });
});

describe('RecordSchema/SetSchema/MapSchema — type rejection', () => {
  it('RecordSchema rejects non-objects', () => {
    expect(record(string(), number()).safeParse('nope').success).toBe(false);
    expect(record(string(), number()).safeParse([1, 2]).success).toBe(false);
  });

  it('SetSchema rejects non-Sets', () => {
    expect(setSchema(number()).safeParse([1, 2]).success).toBe(false);
  });

  it('MapSchema rejects non-Maps', () => {
    expect(mapSchema(string(), number()).safeParse({}).success).toBe(false);
  });
});

describe('ObjectSchema — deepPartial()', () => {
  it('recursively makes nested object fields optional', () => {
    const Address = object({ city: string().minLength(2) });
    const User = object({ name: string(), address: Address }).deepPartial();
    expect(User.safeParse({})).toEqual({ success: true, data: {} });
    expect(User.safeParse({ address: {} })).toEqual({ success: true, data: { address: {} } });
    expect(User.safeParse({ address: { city: 'X' } }).success).toBe(false);
  });
});

describe('IntersectionSchema — merge semantics and failure propagation', () => {
  it('merges two object schemas', () => {
    const S = intersection(object({ a: number() }), object({ b: string() }));
    expect(S.safeParse({ a: 1, b: 'x' })).toEqual({ success: true, data: { a: 1, b: 'x' } });
  });

  it('fails if either side fails', () => {
    const S = intersection(object({ a: number() }), object({ b: string() }));
    expect(S.safeParse({ a: 1, b: 2 }).success).toBe(false);
  });

  it('non-object intersections keep the second branch\'s value (primitive merge)', () => {
    const S = intersection(string(), string());
    expect(S.safeParse('x')).toEqual({ success: true, data: 'x' });
  });
});

describe('NativeEnumSchema — non-string/number input', () => {
  enum Role { Admin = 'ADMIN' }
  it('rejects booleans/objects outright (type guard before the value-set check)', () => {
    expect(nativeEnum(Role).safeParse(true).success).toBe(false);
    expect(nativeEnum(Role).safeParse({}).success).toBe(false);
  });
});

describe('DiscriminatedUnionSchema — non-object input', () => {
  it('rejects non-objects with invalid_type', () => {
    const S = discriminatedUnion('type', { click: object({ x: number() }) });
    const result = S.safeParse('nope');
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0].code).toBe('invalid_type');
  });
});

describe('LazySchema — recursive schemas', () => {
  it('resolves the getter lazily to support self-referencing schemas', () => {
    const TreeSchema: any = object({
      value: number(),
      children: array(lazy(() => TreeSchema)),
    });
    const result = TreeSchema.safeParse({ value: 1, children: [{ value: 2, children: [] }] });
    expect(result.success).toBe(true);
  });
});

describe('coerce — boolean passthrough branch', () => {
  it('passes real booleans through unchanged (no string coercion needed)', () => {
    expect(coerce.boolean().safeParse(true)).toEqual({ success: true, data: true });
    expect(coerce.boolean().safeParse(false)).toEqual({ success: true, data: false });
  });
});

describe('ValiValidError — empty issues array', () => {
  it('falls back to a generic message when constructed with no issues', () => {
    const err = new ValiValidError([]);
    expect(err.message).toBe('Validation failed');
  });
});

describe('runChecks() — guards against a sync check returning a Promise', () => {
  it('throws a clear error instead of silently misreporting', () => {
    const ctx = createRootContext('x') as ParseContext;
    const checks = [{ code: 'weird', validate: () => Promise.resolve(true) as any }];
    expect(() => runChecks(checks as any, 'x', ctx)).toThrow(/runChecksAsync/);
  });
});

describe('describeReceivedType() — every branch of the "received" label', () => {
  it('labels undefined, Map, and Set distinctly from plain objects', async () => {
    const { describeReceivedType } = await import('../core/types');
    expect(describeReceivedType(undefined)).toBe('undefined');
    expect(describeReceivedType(new Map())).toBe('map');
    expect(describeReceivedType(new Set())).toBe('set');
  });
});

describe('runChecksAsync() — criteriaMode "firstError" stops at the first failing async check', () => {
  it('returns false after only the first of two failing async checks, not both', async () => {
    const ctx = createRootContext('x', { criteriaMode: 'firstError' }) as ParseContext;
    let secondCheckRan = false;
    const checks = [
      { code: 'first', validate: async () => false },
      { code: 'second', validate: async () => { secondCheckRan = true; return false; } },
    ];
    const ok = await runChecksAsync(checks as any, 'x', ctx);
    expect(ok).toBe(false);
    expect(ctx.issues).toHaveLength(1);
    expect(ctx.issues[0].code).toBe('first');
    expect(secondCheckRan).toBe(false);
  });
});

describe('Schema — parseAsync() rejects with ValiValidError on invalid async input', () => {
  it('throws ValiValidError (not just safeParseAsync resolving success:false)', async () => {
    registerValidatorAsync('coverageGapUnique', { asyncFn: async (v) => v !== 'taken' });
    const s = string().check('coverageGapUnique');
    await expect(s.parseAsync('taken')).rejects.toBeInstanceOf(ValiValidError);
  });
});

describe('form/index.ts — re-export subpath', () => {
  it('re-exports FormController', () => {
    const schema = object({ name: string() });
    const controller = new FormController(schema);
    expect(controller).toBeInstanceOf(FormController);
  });
});

describe('Schema#_encode() — reserved identity hook for future codec nodes', () => {
  it('returns the value unchanged by default', () => {
    expect(string()._encode('x')).toBe('x');
  });
});

describe('Validators not yet wired to a public schema method — unit-tested directly', () => {
  it('validateDateFormat() matches a value against a named date format', async () => {
    const { validateDateFormat, DateFormat } = await import('../validators/date');
    expect(validateDateFormat('2026-01-01', DateFormat['YYYY-MM-DD'])).toBe(true);
    expect(validateDateFormat('01-01-2026', DateFormat['YYYY-MM-DD'])).toBe(false);
  });

  it('validateMinDate()/validateMaxDate() reject when the bound itself is an invalid Date', async () => {
    const { validateMinDate, validateMaxDate } = await import('../validators/date');
    expect(validateMinDate(new Date('2026-01-01'), new Date('not-a-date'))).toBe(false);
    expect(validateMaxDate(new Date('2026-01-01'), new Date('not-a-date'))).toBe(false);
  });

  it('validateTime() matches 24h and 12h time formats', async () => {
    const { validateTime } = await import('../validators/date');
    expect(validateTime('23:59')).toBe(true);
    expect(validateTime('23:59', '24h')).toBe(true);
    expect(validateTime('11:59 PM', '12h')).toBe(true);
    expect(validateTime('bad')).toBe(false);
  });

  it('validateRequired() direct branches for every supported type', async () => {
    const { validateRequired } = await import('../validators/string');
    expect(validateRequired('  ')).toBe(false);
    expect(validateRequired('x')).toBe(true);
    expect(validateRequired(0)).toBe(true);
    expect(validateRequired(false)).toBe(true);
    expect(validateRequired(new Date('invalid'))).toBe(false);
    expect(validateRequired(new Date())).toBe(true);
    expect(validateRequired([])).toBe(false);
    expect(validateRequired([1])).toBe(true);
    expect(validateRequired(null)).toBe(false);
    expect(validateRequired({})).toBe(true);
    expect(validateRequired(new File(['x'], 'a.txt'))).toBe(true);
  });

  it('validatePrecision() uses the raw value as-is when it is not a number', async () => {
    const { validatePrecision } = await import('../validators/number');
    expect(validatePrecision('1.23', 2)).toBe(true);
    expect(validatePrecision('1.234', 2)).toBe(false);
  });

  it('validateArrayUnique() rejects non-array input directly', async () => {
    const { validateArrayUnique } = await import('../validators/array');
    expect(validateArrayUnique('not-an-array')).toBe(false);
  });

  it('validateMimeType() falls back to "" when given a value with no string .type', async () => {
    const { validateMimeType } = await import('../validators/string');
    expect(validateMimeType({ notType: 1 }, ['image/*'])).toBe(false);
    expect(validateMimeType({ type: 'image/png' }, ['image/*'])).toBe(true);
  });
});

describe('literal() — error params carry the expected literal', () => {
  it('reports the literal value expected', () => {
    const result = literal(42).safeParse(7);
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0].params).toEqual({ expected: 42 });
  });
});
