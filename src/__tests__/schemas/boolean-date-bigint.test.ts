import { describe, it, expect } from 'vitest';
import { boolean } from '../../schemas/boolean';
import { date } from '../../schemas/date';
import * as v from '../../validators/date';
import { bigint } from '../../schemas/bigint';

describe('BooleanSchema', () => {
  it('accepts only real booleans (no coercion here — see coerce.boolean in Phase 3)', () => {
    expect(boolean().safeParse(true)).toEqual({ success: true, data: true });
    expect(boolean().safeParse('true').success).toBe(false);
  });

  it('refine() can still fail a valid-typed boolean', () => {
    expect(boolean().refine((v) => v === true, 'must be true').safeParse(false).success).toBe(false);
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
    const past = new Date(Date.now() - 86400000);
    expect(date().futureDate().safeParse(future).success).toBe(true);
    expect(date().futureDate().safeParse(past).success).toBe(false);
    expect(date().pastDate().safeParse(past).success).toBe(true);
    expect(date().pastDate().safeParse(future).success).toBe(false);
  });
  it('minDate()/maxDate() checks', () => {
    const min = new Date('2026-01-01');
    const max = new Date('2026-12-31');
    expect(date().minDate(min).safeParse(new Date('2026-06-01')).success).toBe(true);
    expect(date().minDate(min).safeParse(new Date('2025-01-01')).success).toBe(false);
    expect(date().maxDate(max).safeParse(new Date('2026-06-01')).success).toBe(true);
    expect(date().maxDate(max).safeParse(new Date('2027-01-01')).success).toBe(false);
  });
  it('dateAfter()/dateBefore() checks', () => {
    const ref = new Date('2026-06-01');
    expect(date().dateAfter(ref).safeParse(new Date('2026-07-01')).success).toBe(true);
    expect(date().dateAfter(ref).safeParse(new Date('2026-05-01')).success).toBe(false);
    expect(date().dateBefore(ref).safeParse(new Date('2026-05-01')).success).toBe(true);
    expect(date().dateBefore(ref).safeParse(new Date('2026-07-01')).success).toBe(false);
  });

  it('minAge()/maxAge() checks (v4.7.0)', () => {
    const turns18Today = new Date();
    turns18Today.setFullYear(turns18Today.getFullYear() - 18);
    const turns17Today = new Date();
    turns17Today.setFullYear(turns17Today.getFullYear() - 17);
    expect(date().minAge(18).safeParse(turns18Today).success).toBe(true);
    expect(date().minAge(18).safeParse(turns17Today).success).toBe(false);
    expect(date().maxAge(65).safeParse(turns17Today).success).toBe(true);
    const turns70Today = new Date();
    turns70Today.setFullYear(turns70Today.getFullYear() - 70);
    expect(date().maxAge(65).safeParse(turns70Today).success).toBe(false);
  });

  it('dateBetween() check (v4.7.0)', () => {
    const schema = date().dateBetween(new Date('2026-01-01'), new Date('2026-12-31'));
    expect(schema.safeParse(new Date('2026-06-01')).success).toBe(true);
    expect(schema.safeParse(new Date('2025-12-31')).success).toBe(false);
    expect(schema.safeParse(new Date('2027-01-01')).success).toBe(false);
  });

  it('isWeekday()/isWeekend() checks (v4.7.0)', () => {
    // Compute a real Monday and a real Saturday relative to today, instead of a hardcoded date,
    // so this test doesn't depend on what day it happens to run.
    const now = new Date();
    const monday = new Date(now);
    monday.setDate(now.getDate() + ((1 - now.getDay() + 7) % 7 || 7));
    const saturday = new Date(now);
    saturday.setDate(now.getDate() + ((6 - now.getDay() + 7) % 7 || 7));
    expect(date().isWeekday().safeParse(monday).success).toBe(true);
    expect(date().isWeekday().safeParse(saturday).success).toBe(false);
    expect(date().isWeekend().safeParse(saturday).success).toBe(true);
    expect(date().isWeekend().safeParse(monday).success).toBe(false);
  });

  it('withinNext()/withinLast() checks (v4.7.0)', () => {
    const inThreeDays = new Date(Date.now() + 3 * 86400000);
    const inTenDays = new Date(Date.now() + 10 * 86400000);
    const threeDaysAgo = new Date(Date.now() - 3 * 86400000);
    const tenDaysAgo = new Date(Date.now() - 10 * 86400000);
    expect(date().withinNext(7 * 86400000).safeParse(inThreeDays).success).toBe(true);
    expect(date().withinNext(7 * 86400000).safeParse(inTenDays).success).toBe(false);
    expect(date().withinLast(7 * 86400000).safeParse(threeDaysAgo).success).toBe(true);
    expect(date().withinLast(7 * 86400000).safeParse(tenDaysAgo).success).toBe(false);
  });

  it('isToday() check (v4.7.0)', () => {
    expect(date().isToday().safeParse(new Date()).success).toBe(true);
    expect(date().isToday().safeParse(new Date(Date.now() - 2 * 86400000)).success).toBe(false);
  });

  it('every new v4.7.0 date check rejects an invalid Date the same way as the pre-existing checks', () => {
    const invalid = new Date('not-a-date');
    // DateSchema._parse() already rejects a structurally-invalid Date before any check runs
    // (confirmed by the first test in this describe block) — these call the validator functions
    // directly to guard against a future refactor that routes an invalid Date into a check.
    expect(v.validateMinAge(invalid, 18)).toBe(false);
    expect(v.validateMaxAge(invalid, 65)).toBe(false);
    expect(v.validateDateBetween(invalid, new Date(), new Date())).toBe(false);
    expect(v.validateDateBetween(new Date(), invalid, new Date())).toBe(false);
    expect(v.validateDateBetween(new Date(), new Date(), invalid)).toBe(false);
    expect(v.validateIsWeekday(invalid)).toBe(false);
    expect(v.validateIsWeekend(invalid)).toBe(false);
    expect(v.validateWithinNext(invalid, 1000)).toBe(false);
    expect(v.validateWithinLast(invalid, 1000)).toBe(false);
    expect(v.validateIsToday(invalid)).toBe(false);
  });
});

describe('BigIntSchema', () => {
  it('accepts only bigint', () => {
    expect(bigint().safeParse(BigInt(10))).toEqual({ success: true, data: BigInt(10) });
    expect(bigint().safeParse(10).success).toBe(false);
  });

  it('refine() can still fail a valid-typed bigint', () => {
    expect(bigint().refine((v) => v > BigInt(0), 'must be positive').safeParse(BigInt(-1)).success).toBe(false);
  });
});
