import { describe, it, expect } from 'vitest';
import { coerce } from '../../coerce/index';

describe('coerce.*', () => {
  it('coerce.number() converts and rejects empty/NaN', () => {
    expect(coerce.number().safeParse('42')).toEqual({ success: true, data: 42 });
    expect(coerce.number().safeParse('').success).toBe(false);
    expect(coerce.number().safeParse('abc').success).toBe(false);
  });

  it('coerce.string() stringifies', () => {
    expect(coerce.string().safeParse(42)).toEqual({ success: true, data: '42' });
  });

  it('coerce.date() parses valid date strings, rejects invalid', () => {
    const r = coerce.date().safeParse('2026-01-01');
    expect(r.success).toBe(true);
    expect(coerce.date().safeParse('not-a-date').success).toBe(false);
  });

  it('coerce.boolean() uses intelligent string mapping — "false" stays false (unlike Zod)', () => {
    expect(coerce.boolean().safeParse('true')).toEqual({ success: true, data: true });
    expect(coerce.boolean().safeParse('false')).toEqual({ success: true, data: false });
    expect(coerce.boolean().safeParse('1')).toEqual({ success: true, data: true });
    expect(coerce.boolean().safeParse('0')).toEqual({ success: true, data: false });
    expect(coerce.boolean().safeParse('yes')).toEqual({ success: true, data: true });
    expect(coerce.boolean().safeParse('no')).toEqual({ success: true, data: false });
    expect(coerce.boolean().safeParse('on')).toEqual({ success: true, data: true });
    expect(coerce.boolean().safeParse('off')).toEqual({ success: true, data: false });
    expect(coerce.boolean().safeParse('')).toEqual({ success: true, data: false });
    expect(coerce.boolean().safeParse('maybe').success).toBe(false);
  });

  it('coerce.boolean() rejects a non-boolean, non-string input (e.g. a number) directly', () => {
    expect(coerce.boolean().safeParse(42).success).toBe(false);
  });

  it('coerce.number() chains NumberSchema checks directly (no .pipe() needed)', () => {
    expect(coerce.number().int().positive().safeParse('42')).toEqual({ success: true, data: 42 });
    expect(coerce.number().int().positive().safeParse('42.5').success).toBe(false);
    expect(coerce.number().int().positive().safeParse('-5').success).toBe(false);
  });

  it('coerce.string() chains StringSchema checks directly', () => {
    expect(coerce.string().minLength(3).safeParse(12345)).toEqual({ success: true, data: '12345' });
    expect(coerce.string().minLength(3).safeParse(5).success).toBe(false);
  });

  it('coerce.date() chains DateSchema checks directly', () => {
    const minDate = new Date('2000-01-01');
    expect(coerce.date().minDate(minDate).safeParse('2026-01-01').success).toBe(true);
    expect(coerce.date().minDate(minDate).safeParse('1999-01-01').success).toBe(false);
  });

  it('coerce.boolean() regression — coercion unchanged after extending BooleanSchema', () => {
    expect(coerce.boolean().safeParse(true)).toEqual({ success: true, data: true });
    expect(coerce.boolean().safeParse('on')).toEqual({ success: true, data: true });
  });

  it('coerce schemas still run refine()/superRefine() after chain-method refactor', () => {
    const r = coerce
      .date()
      .refine((d) => d.getFullYear() >= 2024, 'too old')
      .safeParse('2000-01-01');
    expect(r.success).toBe(false);

    const ok = coerce
      .number()
      .refine((n) => n > 0, 'must be positive')
      .safeParse('10');
    expect(ok).toEqual({ success: true, data: 10 });
  });
});
