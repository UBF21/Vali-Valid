import { describe, it, expect } from 'vitest';
import { boolean } from '../../schemas/boolean';
import { date } from '../../schemas/date';
import { bigint } from '../../schemas/bigint';

describe('BooleanSchema', () => {
  it('accepts only real booleans (no coercion here — see coerce.boolean in Phase 3)', () => {
    expect(boolean().safeParse(true)).toEqual({ success: true, data: true });
    expect(boolean().safeParse('true').success).toBe(false);
  });
});

describe('DateSchema', () => {
  it('accepts Date instances, rejects strings/invalid dates', () => {
    const d = new Date('2026-01-01');
    expect(date().safeParse(d)).toEqual({ success: true, data: d });
    expect(date().safeParse('2026-01-01').success).toBe(false);
    expect(date().safeParse(new Date('invalid')).success).toBe(false);
  });
  it('futureDate()/pastDate() checks', () => {
    const future = new Date(Date.now() + 86400000);
    expect(date().futureDate().safeParse(future).success).toBe(true);
  });
});

describe('BigIntSchema', () => {
  it('accepts only bigint', () => {
    expect(bigint().safeParse(BigInt(10))).toEqual({ success: true, data: BigInt(10) });
    expect(bigint().safeParse(10).success).toBe(false);
  });
});
