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
});
