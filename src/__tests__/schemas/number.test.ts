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
});
