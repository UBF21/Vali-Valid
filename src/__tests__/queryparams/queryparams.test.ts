import { describe, it, expect } from 'vitest';
import { queryParams, queryParamsFromSearchParams } from '../../queryparams/index';
import { string } from '../../schemas/string';
import { number } from '../../schemas/number';
import { boolean } from '../../schemas/boolean';
import { date } from '../../schemas/date';
import { coerce } from '../../coerce/index';
import { Schema } from '../../core/schema';
import { INVALID, valid } from '../../core/types';
import type { ParseContext } from '../../core/context';

describe('queryParams()', () => {
  it('implicitly coerces a plain number() field from the raw query string, no vv.coerce needed', () => {
    const schema = queryParams({ page: number().int().greaterThanOrEqual(1) });
    expect(schema.safeParse({ page: '3' })).toEqual({ success: true, data: { page: 3 } });
    expect(schema.safeParse({ page: '0' }).success).toBe(false);
  });

  it('implicitly coerces a plain boolean() field ("true"/"false"/"1"/"0")', () => {
    const schema = queryParams({ active: boolean() });
    expect(schema.safeParse({ active: 'true' })).toEqual({ success: true, data: { active: true } });
    expect(schema.safeParse({ active: '0' })).toEqual({ success: true, data: { active: false } });
  });

  it('implicitly coerces a plain date() field from an ISO-ish query string', () => {
    const schema = queryParams({ since: date() });
    const r = schema.safeParse({ since: '2026-01-01' });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.since).toBeInstanceOf(Date);
  });

  it('an unparseable date string is left as a string, not coerced to an Invalid Date, so the schema reports a clean error', () => {
    const schema = queryParams({ since: date() });
    expect(schema.safeParse({ since: 'not-a-date' }).success).toBe(false);
  });

  it('leaves string() fields untouched (no coercion needed)', () => {
    const schema = queryParams({ q: string() });
    expect(schema.safeParse({ q: 'hello' })).toEqual({ success: true, data: { q: 'hello' } });
  });

  it('a repeated query key (string[]) populates an array()-typed field directly', () => {
    const schema = queryParams({ tags: string().array() });
    expect(schema.safeParse({ tags: ['a', 'b'] })).toEqual({ success: true, data: { tags: ['a', 'b'] } });
  });

  it('a SINGLE occurrence of a repeated-capable key still wraps into a one-element array for an array()-typed field', () => {
    const schema = queryParams({ tags: string().array() });
    expect(schema.safeParse({ tags: 'a' })).toEqual({ success: true, data: { tags: ['a'] } });
  });

  it('a scalar field fed multiple values (repeated key) takes the LAST value (documented HTTP convention)', () => {
    const schema = queryParams({ sort: string() });
    expect(schema.safeParse({ sort: ['asc', 'desc'] })).toEqual({ success: true, data: { sort: 'desc' } });
  });

  it('array() of number() coerces every element', () => {
    const schema = queryParams({ ids: number().array() });
    expect(schema.safeParse({ ids: ['1', '2', '3'] })).toEqual({ success: true, data: { ids: [1, 2, 3] } });
  });

  it('a missing query param combined with .default() resolves to the default, not an error', () => {
    const schema = queryParams({ page: number().int().default(1) });
    expect(schema.safeParse({})).toEqual({ success: true, data: { page: 1 } });
  });

  it('a missing query param combined with .optional() resolves to undefined', () => {
    const schema = queryParams({ q: string().optional() });
    expect(schema.safeParse({})).toEqual({ success: true, data: { q: undefined } });
  });

  it('coercion through .optional()/.default() wrappers still finds the right leaf type (number/boolean/date behind a modifier)', () => {
    const schema = queryParams({
      page: number().int().optional(),
      active: boolean().default(false),
    });
    expect(schema.safeParse({ page: '5', active: 'true' })).toEqual({ success: true, data: { page: 5, active: true } });
    expect(schema.safeParse({})).toEqual({ success: true, data: { page: undefined, active: false } });
  });

  it('an explicit vv.coerce.number() field still works unchanged (no double-coercion breakage)', () => {
    const schema = queryParams({ page: coerce.number().int() });
    expect(schema.safeParse({ page: '7' })).toEqual({ success: true, data: { page: 7 } });
  });

  it('a genuinely unparseable numeric string fails with a dedicated invalidQueryParam issue, not the generic field type error', () => {
    const schema = queryParams({ page: number() });
    const r = schema.safeParse({ page: 'not-a-number' });
    expect(r.success).toBe(false);
    if (!r.success) {
      expect(r.error.issues[0].code).toBe('invalidQueryParam');
      expect(r.error.issues[0].path).toEqual(['page']);
      expect(r.error.issues[0].message).toMatch(/page/i);
      expect(r.error.issues[0].message).toMatch(/number/i);
    }
  });

  it('an empty-string value for a number field fails cleanly with invalidQueryParam rather than coercing to 0', () => {
    const schema = queryParams({ page: number() });
    const r = schema.safeParse({ page: '' });
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0].code).toBe('invalidQueryParam');
  });

  it('an unrecognized boolean string (not true/false/1/0) fails with invalidQueryParam instead of silently passing through as a string', () => {
    const schema = queryParams({ active: boolean() });
    const r = schema.safeParse({ active: 'yes' });
    expect(r.success).toBe(false);
    if (!r.success) {
      expect(r.error.issues[0].code).toBe('invalidQueryParam');
      expect(r.error.issues[0].message).toMatch(/boolean/i);
    }
  });

  it('an unparseable date string fails with invalidQueryParam, naming the field and the expected type', () => {
    const schema = queryParams({ since: date() });
    const r = schema.safeParse({ since: 'not-a-date' });
    expect(r.success).toBe(false);
    if (!r.success) {
      expect(r.error.issues[0].code).toBe('invalidQueryParam');
      expect(r.error.issues[0].message).toMatch(/since/i);
      expect(r.error.issues[0].message).toMatch(/date/i);
    }
  });

  it('a plain string() field never produces an invalidQueryParam issue (no target type to fail against)', () => {
    const schema = queryParams({ q: string().minLength(3) });
    const r = schema.safeParse({ q: 'ab' });
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0].code).not.toBe('invalidQueryParam');
  });

  it('repeatedKeyStrategy "first" takes the first value for a scalar field fed a repeated key', () => {
    const schema = queryParams({ sort: string() }, { repeatedKeyStrategy: 'first' });
    expect(schema.safeParse({ sort: ['asc', 'desc'] })).toEqual({ success: true, data: { sort: 'asc' } });
  });

  it('repeatedKeyStrategy "last" (the default) takes the last value for a scalar field fed a repeated key', () => {
    const schema = queryParams({ sort: string() }, { repeatedKeyStrategy: 'last' });
    expect(schema.safeParse({ sort: ['asc', 'desc'] })).toEqual({ success: true, data: { sort: 'desc' } });
  });

  it('repeatedKeyStrategy "all" refuses to collapse — passes the full array through, which a scalar field schema correctly rejects', () => {
    const schema = queryParams({ sort: string() }, { repeatedKeyStrategy: 'all' });
    const r = schema.safeParse({ sort: ['asc', 'desc'] });
    expect(r.success).toBe(false);
  });

  it('repeatedKeyStrategy "all" lets an array()-typed field receive every value as before (unaffected by the strategy)', () => {
    const schema = queryParams({ tags: string().array() }, { repeatedKeyStrategy: 'all' });
    expect(schema.safeParse({ tags: ['a', 'b'] })).toEqual({ success: true, data: { tags: ['a', 'b'] } });
  });

  it('repeatedKeyStrategy defaults to "last" when no options are passed at all (back-compat)', () => {
    const schema = queryParams({ sort: string() });
    expect(schema.safeParse({ sort: ['asc', 'desc'] })).toEqual({ success: true, data: { sort: 'desc' } });
  });

  it('.refine() chained on the whole queryParams() schema runs correctly (it is a real ObjectSchema)', () => {
    const schema = queryParams({ min: number(), max: number() }).refine(
      (v) => v.min <= v.max,
      'min must be <= max'
    );
    expect(schema.safeParse({ min: '5', max: '1' }).success).toBe(false);
    expect(schema.safeParse({ min: '1', max: '5' }).success).toBe(true);
  });

  it('.strict() chained on the whole queryParams() schema rejects unexpected query keys', () => {
    const schema = queryParams({ page: number() }).strict();
    expect(schema.safeParse({ page: '1', unexpected: 'x' }).success).toBe(false);
    expect(schema.safeParse({ page: '1' }).success).toBe(true);
  });

  it('async refine on a coerced field runs correctly under safeParseAsync()', async () => {
    const schema = queryParams({
      page: number().refine(async (v) => {
        await new Promise((r) => setTimeout(r, 1));
        return v > 0;
      }, 'must be positive'),
    });
    await expect(schema.safeParseAsync({ page: '-1' })).resolves.toMatchObject({ success: false });
    await expect(schema.safeParseAsync({ page: '5' })).resolves.toEqual({ success: true, data: { page: 5 } });
  });

  it('__proto__ as a query key is dropped, not merged into the output (same guard as object())', () => {
    const malicious = JSON.parse('{"__proto__": "x", "page": "1"}');
    const schema = queryParams({ page: number() });
    const r = schema.safeParse(malicious);
    expect(r.success).toBe(true);
    if (r.success) expect(Object.keys(r.data)).toEqual(['page']);
  });

  it('queryParamsFromSearchParams() converts a real URLSearchParams into the raw-object shape queryParams() expects', () => {
    const usp = new URLSearchParams('page=3&tags=a&tags=b&active=true');
    const raw = queryParamsFromSearchParams(usp);
    expect(raw).toEqual({ page: '3', tags: ['a', 'b'], active: 'true' });

    const schema = queryParams({ page: number(), tags: string().array(), active: boolean() });
    expect(schema.safeParse(raw)).toEqual({ success: true, data: { page: 3, tags: ['a', 'b'], active: true } });
  });

  it('a full realistic search/listing query end to end', () => {
    const SearchSchema = queryParams({
      page: number().int().greaterThanOrEqual(1).default(1),
      pageSize: number().int().greaterThanOrEqual(1).max(100).default(20),
      tags: string().array().optional(),
      includeArchived: boolean().default(false),
    });
    const usp = new URLSearchParams('page=2&tags=urgent&tags=bug');
    const result = SearchSchema.safeParse(queryParamsFromSearchParams(usp));
    expect(result).toEqual({
      success: true,
      data: { page: 2, pageSize: 20, tags: ['urgent', 'bug'], includeArchived: false },
    });
  });

  // Regression: when `vali-valid/queryparams` is published as its own bundled subpath (separate
  // from the main `vali-valid` entry `number()`/`boolean()`/`date()` are normally imported from),
  // each bundle carries its OWN copy of these schema classes — `leaf instanceof NumberSchema`
  // would silently return false for a `leaf` built from a different bundle's `NumberSchema`,
  // quietly disabling coercion instead of erroring. Simulated here with a locally-defined class
  // that is genuinely NOT the imported `NumberSchema` (different reference) but shares its name —
  // exactly the shape of two independent bundles' copies of the same source class.
  it('coerces correctly even when the field schema is a different class instance sharing the same name (cross-bundle scenario)', () => {
    class NumberSchema extends Schema<number> {
      _parse(input: unknown, ctx: ParseContext) {
        if (typeof input !== 'number') {
          ctx.addIssue({ code: 'invalid_type', message: 'Expected number' });
          return INVALID;
        }
        return valid(input);
      }
    }
    const fakeNumberField = new NumberSchema();
    expect(fakeNumberField).not.toBeInstanceOf(number().constructor);
    const schema = queryParams({ page: fakeNumberField });
    expect(schema.safeParse({ page: '3' })).toEqual({ success: true, data: { page: 3 } });
  });
});
