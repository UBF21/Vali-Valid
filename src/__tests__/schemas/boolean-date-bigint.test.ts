import { describe, it, expect, vi } from 'vitest';
import { boolean } from '../../schemas/boolean';
import { date } from '../../schemas/date';
import * as v from '../../validators/date';
import { bigint } from '../../schemas/bigint';
import { setDefaultTimezone, getDefaultTimezone } from '../../core/timezone';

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

  it('isWeekday()/isWeekend() respect an explicit timezone instead of the runtime local timezone (v4.7.1)', () => {
    // Chosen so UTC and America/Los_Angeles (UTC-8 in January, no DST) land on different
    // calendar days — self-verified against Intl directly rather than hardcoded weekday names.
    const instant = new Date('2026-01-03T05:00:00Z');
    const utcDay = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short' }).format(instant);
    const laDay = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', weekday: 'short' }).format(instant);
    expect(utcDay).not.toBe(laDay); // confirms this instant actually crosses a calendar-day boundary
    expect(v.validateIsWeekday(instant, 'UTC')).toBe(!['Sat', 'Sun'].includes(utcDay));
    expect(v.validateIsWeekend(instant, 'America/Los_Angeles')).toBe(['Sat', 'Sun'].includes(laDay));
  });

  it('minAge() respects an explicit timezone when deciding whether the birthday has occurred yet this year (v4.7.1)', () => {
    vi.useFakeTimers();
    try {
      // "now" = Jan 1 2026 00:00 UTC exactly / Dec 31 2025 21:00 in Los Angeles (UTC-8) — the
      // birthday (Jan 1) has arrived in UTC but not yet in LA.
      vi.setSystemTime(new Date('2026-01-01T05:00:00Z'));
      const birthdate = new Date('2008-01-01T12:00:00Z'); // noon UTC both years, so this date never shifts day in LA either
      expect(v.validateMinAge(birthdate, 18, 'UTC')).toBe(true); // turns 18 exactly today, in UTC
      expect(v.validateMinAge(birthdate, 18, 'America/Los_Angeles')).toBe(false); // still 17 — LA's Jan 1 hasn't arrived
      expect(v.validateMaxAge(birthdate, 17, 'America/Los_Angeles')).toBe(true); // confirms it's exactly 17, not younger
    } finally {
      vi.useRealTimers();
    }
  });

  it('DateSchema.isWeekday()/.minAge() accept an options.timezone override at the schema level (v4.7.1)', () => {
    const instant = new Date('2026-01-03T05:00:00Z'); // Saturday in UTC, Friday in LA (see test above)
    expect(date().isWeekday(undefined, { timezone: 'UTC' }).safeParse(instant).success).toBe(false);
    expect(date().isWeekday(undefined, { timezone: 'America/Los_Angeles' }).safeParse(instant).success).toBe(true);
  });

  it('an invalid IANA timezone string reports a clear error, not a mislabeled "max_depth_exceeded" (regression, v4.7.3)', () => {
    const result = date().isWeekday(undefined, { timezone: 'Not/A/Zone' }).safeParse(new Date());
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].code).toBe('invalid_check_configuration');
    }
  });

  it('setDefaultTimezone()/getDefaultTimezone() provide the fallback when no per-call timezone is given (v4.7.1)', () => {
    expect(getDefaultTimezone()).toBeUndefined(); // default: runtime's own local timezone
    setDefaultTimezone('America/Los_Angeles');
    try {
      expect(getDefaultTimezone()).toBe('America/Los_Angeles');
      const instant = new Date('2026-01-03T05:00:00Z'); // Saturday in UTC, Friday in LA
      expect(date().isWeekday().safeParse(instant).success).toBe(true); // picks up the global default
      expect(date().isWeekday(undefined, { timezone: 'UTC' }).safeParse(instant).success).toBe(false); // explicit override still wins
    } finally {
      setDefaultTimezone(undefined);
    }
  });

  it('dateBetween()/withinNext()/withinLast() are unaffected by timezone — they compare absolute instants (v4.7.1)', () => {
    setDefaultTimezone('Pacific/Kiritimati'); // UTC+14, about as extreme an offset as exists
    try {
      expect(date().dateBetween(new Date('2026-01-01'), new Date('2026-12-31')).safeParse(new Date('2026-06-01')).success).toBe(true);
      expect(date().withinNext(7 * 86400000).safeParse(new Date(Date.now() + 3 * 86400000)).success).toBe(true);
    } finally {
      setDefaultTimezone(undefined);
    }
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
