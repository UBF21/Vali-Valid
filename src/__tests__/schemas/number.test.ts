import { describe, it, expect } from 'vitest';
import { number } from '../../schemas/number';

describe('NumberSchema', () => {
  it('rejects non-numbers and NaN', () => {
    expect(number().safeParse('5').success).toBe(false);
    expect(number().safeParse(NaN).success).toBe(false);
  });

  it('int()/positive()/multipleOf() checks', () => {
    expect(number().int().safeParse(5)).toEqual({ success: true, data: 5 });
    expect(number().int().safeParse(5.5).success).toBe(false);
    expect(number().positive().safeParse(-1).success).toBe(false);
    expect(number().multipleOf(5).safeParse(10)).toEqual({ success: true, data: 10 });
  });

  it('numberRange() carries min/max params', () => {
    const r = number().numberRange(1, 10).safeParse(20);
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0].params).toEqual({ min: 1, max: 10 });
  });

  it('negative() checks', () => {
    expect(number().negative().safeParse(-1)).toEqual({ success: true, data: -1 });
    expect(number().negative().safeParse(1).success).toBe(false);
  });

  it('greaterThan()/lessThan() checks', () => {
    expect(number().greaterThan(5).safeParse(6)).toEqual({ success: true, data: 6 });
    expect(number().greaterThan(5).safeParse(5).success).toBe(false);
    expect(number().lessThan(5).safeParse(4)).toEqual({ success: true, data: 4 });
    expect(number().lessThan(5).safeParse(5).success).toBe(false);
  });

  it('greaterThanOrEqual()/lessThanOrEqual() checks', () => {
    expect(number().greaterThanOrEqual(5).safeParse(5)).toEqual({ success: true, data: 5 });
    expect(number().greaterThanOrEqual(5).safeParse(4).success).toBe(false);
    expect(number().lessThanOrEqual(5).safeParse(5)).toEqual({ success: true, data: 5 });
    expect(number().lessThanOrEqual(5).safeParse(6).success).toBe(false);
  });

  it('precision() checks', () => {
    expect(number().precision(2).safeParse(1.23)).toEqual({ success: true, data: 1.23 });
    expect(number().precision(2).safeParse(1.234).success).toBe(false);
    expect(number().precision(2).safeParse(5)).toEqual({ success: true, data: 5 }); // no decimal point at all
  });

  it('finite() checks', () => {
    expect(number().finite().safeParse(42)).toEqual({ success: true, data: 42 });
    expect(number().finite().safeParse(Infinity).success).toBe(false);
  });

  it('port() checks', () => {
    expect(number().port().safeParse(8080)).toEqual({ success: true, data: 8080 });
    expect(number().port().safeParse(99999).success).toBe(false);
  });

  describe('Zod-familiarity aliases', () => {
    it('min() is identical to greaterThanOrEqual(), including issue codes, for a passing and a failing case', () => {
      expect(number().min(5).safeParse(5)).toEqual(number().greaterThanOrEqual(5).safeParse(5));
      const alias = number().min(5).safeParse(4);
      const canonical = number().greaterThanOrEqual(5).safeParse(4);
      expect(alias.success).toBe(false);
      expect(alias).toEqual(canonical);
    });

    it('min() boundary: passes at exactly n (inclusive, like greaterThanOrEqual), NOT wired to the exclusive greaterThan()', () => {
      expect(number().min(10).safeParse(10).success).toBe(true);
      expect(number().greaterThan(10).safeParse(10).success).toBe(false); // sanity: exclusive variant fails at the boundary
    });

    it('max() is identical to lessThanOrEqual(), including issue codes, for a passing and a failing case', () => {
      expect(number().max(5).safeParse(5)).toEqual(number().lessThanOrEqual(5).safeParse(5));
      const alias = number().max(5).safeParse(6);
      const canonical = number().lessThanOrEqual(5).safeParse(6);
      expect(alias.success).toBe(false);
      expect(alias).toEqual(canonical);
    });

    it('max() boundary: passes at exactly n (inclusive, like lessThanOrEqual), NOT wired to the exclusive lessThan()', () => {
      expect(number().max(10).safeParse(10).success).toBe(true);
      expect(number().lessThan(10).safeParse(10).success).toBe(false); // sanity: exclusive variant fails at the boundary
    });
  });
});
