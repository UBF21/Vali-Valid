// Predicates ported unchanged from v3 `src/constants/index.ts` — same algorithms.
// Do not reimplement — any change here must mirror a change in the v3 source.

export enum DateFormat {
    'YYYY-MM-DD' = 'YYYY-MM-DD',
    'DD-MM-YYYY' = 'DD-MM-YYYY',
    'YYYY/MM/DD' = 'YYYY/MM/DD',
    'DD/MM/YYYY' = 'DD/MM/YYYY',
}

export const DateFormatExpressions: Record<DateFormat, RegExp> = {
    [DateFormat['YYYY-MM-DD']]: /^\d{4}-\d{2}-\d{2}$/,
    [DateFormat['DD-MM-YYYY']]: /^\d{2}-\d{2}-\d{4}$/,
    [DateFormat['YYYY/MM/DD']]: /^\d{4}\/\d{2}\/\d{2}$/,
    [DateFormat['DD/MM/YYYY']]: /^\d{2}\/\d{2}\/\d{4}$/,
};

/** `value` matches `format`'s digit layout (e.g. `YYYY-MM-DD`) purely as a string shape — it
 * does NOT check the date is calendrically valid (`2024-02-31` passes the shape check). */
export const validateDateFormat = (value: string, format: DateFormat): boolean =>
    DateFormatExpressions[format].test(String(value));

/** `value >= minDate`. `false` if either is an invalid `Date` (e.g. `new Date('bad')`). */
export const validateMinDate = (value: Date, minDate: Date): boolean => {
    const date = value;
    const min = minDate;
    if (isNaN(date.getTime()) || isNaN(min.getTime())) return false;
    return date >= min;
};

/** `value <= maxDate`. `false` if either is an invalid `Date`. */
export const validateMaxDate = (value: Date, maxDate: Date): boolean => {
    const date = value;
    const max = maxDate;
    if (isNaN(date.getTime()) || isNaN(max.getTime())) return false;
    return date <= max;
};

/** `value` is strictly after `new Date()` at call time (not a fixed reference point). */
export const validateFutureDate = (value: Date): boolean => {
    const date = value;
    return !isNaN(date.getTime()) && date > new Date();
};

/** `value` is strictly before `new Date()` at call time. */
export const validatePastDate = (value: Date): boolean => {
    const date = value;
    return !isNaN(date.getTime()) && date < new Date();
};

/** `value > ref`. `false` if either is an invalid `Date`. */
export const validateDateAfter = (value: Date, ref: Date): boolean => {
    const d = value;
    const r = ref;
    return !isNaN(d.getTime()) && !isNaN(r.getTime()) && d > r;
};

/** `value < ref`. `false` if either is an invalid `Date`. */
export const validateDateBefore = (value: Date, ref: Date): boolean => {
    const d = value;
    const r = ref;
    return !isNaN(d.getTime()) && !isNaN(r.getTime()) && d < r;
};

// --- New in v4.7.0, ported from a sibling FluentValidation-style C# library's date rules
// (RuleBuilder.DateRules.cs) — these are additive, not v3-mirrored like the predicates above. ---

// --- v4.7.1: timezone support for the calendar-aware checks above (minAge/maxAge/isWeekday/
// isWeekend/isToday) — dateBetween()/withinNext()/withinLast() compare absolute instants, not
// calendar days, so a timezone never changes their result and they're untouched. ---

const WEEKDAY_INDEX: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

/** Year/month(1-12)/day/weekday(0=Sun) of `date` AS OBSERVED IN `timezone` — `undefined` means
 * "the JS runtime's own local timezone" (plain `Date` getters, the pre-v4.7.1 behavior). Uses
 * `Intl.DateTimeFormat` (no timezone-data dependency — relies on the JS engine's built-in ICU
 * data, present in every target this library supports: Node, browsers, Deno, Bun). */
function dateParts(date: Date, timezone: string | undefined): { year: number; month: number; day: number; weekday: number } {
    if (!timezone) {
        return { year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate(), weekday: date.getDay() };
    }
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short' }).formatToParts(date);
    const get = (type: string) => parts.find((p) => p.type === type)!.value;
    return { year: Number(get('year')), month: Number(get('month')), day: Number(get('day')), weekday: WEEKDAY_INDEX[get('weekday')] };
}

/** `value` (a birthdate) to `asOf` (default: now), counted using each one's calendar
 * year/month/day AS OBSERVED IN `timezone` — not a raw millisecond subtraction, so a birthday
 * that hasn't occurred yet this year correctly doesn't count as a full year. */
function ageInYears(value: Date, timezone: string | undefined, asOf: Date = new Date()): number {
    const birth = dateParts(value, timezone);
    const now = dateParts(asOf, timezone);
    let age = now.year - birth.year;
    if (now.month < birth.month || (now.month === birth.month && now.day < birth.day)) age--;
    return age;
}

/** `value` represents a birthdate at least `years` years ago (as of now, in `timezone` —
 * `undefined` uses the runtime's local timezone; see `dateParts()`) — i.e. "age >= years". */
export const validateMinAge = (value: Date, years: number, timezone?: string): boolean => {
    if (isNaN(value.getTime())) return false;
    return ageInYears(value, timezone) >= years;
};

/** `value` represents a birthdate at most `years` years ago (as of now, in `timezone`) — i.e.
 * "age <= years". */
export const validateMaxAge = (value: Date, years: number, timezone?: string): boolean => {
    if (isNaN(value.getTime())) return false;
    return ageInYears(value, timezone) <= years;
};

/** `from <= value <= to`. `false` if any of the three is an invalid `Date`. Compares absolute
 * instants — a timezone would never change this result, so there's no `timezone` parameter. */
export const validateDateBetween = (value: Date, from: Date, to: Date): boolean => {
    if (isNaN(value.getTime()) || isNaN(from.getTime()) || isNaN(to.getTime())) return false;
    return value >= from && value <= to;
};

/** `value` falls on Monday-Friday, as observed in `timezone` (default: runtime's local timezone). */
export const validateIsWeekday = (value: Date, timezone?: string): boolean => {
    if (isNaN(value.getTime())) return false;
    const { weekday } = dateParts(value, timezone);
    return weekday !== 0 && weekday !== 6;
};

/** `value` falls on Saturday or Sunday, as observed in `timezone` (default: runtime's local timezone). */
export const validateIsWeekend = (value: Date, timezone?: string): boolean => {
    if (isNaN(value.getTime())) return false;
    const { weekday } = dateParts(value, timezone);
    return weekday === 0 || weekday === 6;
};

/** `value` is strictly in the future but no more than `ms` milliseconds from now — e.g. "expires
 * within the next 7 days". */
export const validateWithinNext = (value: Date, ms: number): boolean => {
    if (isNaN(value.getTime())) return false;
    const now = Date.now();
    const t = value.getTime();
    return t > now && t <= now + ms;
};

/** `value` is strictly in the past but no more than `ms` milliseconds ago — e.g. "created within
 * the last 24 hours". */
export const validateWithinLast = (value: Date, ms: number): boolean => {
    if (isNaN(value.getTime())) return false;
    const now = Date.now();
    const t = value.getTime();
    return t < now && t >= now - ms;
};

/** `value` falls on today's calendar date, as observed in `timezone` (default: runtime's local
 * timezone) — not a 24h rolling window. */
export const validateIsToday = (value: Date, timezone?: string): boolean => {
    if (isNaN(value.getTime())) return false;
    const a = dateParts(value, timezone);
    const b = dateParts(new Date(), timezone);
    return a.year === b.year && a.month === b.month && a.day === b.day;
};

const REGEX_TIME_24H = /^([01]\d|2[0-3]):([0-5]\d)$/;
const REGEX_TIME_12H = /^(0[1-9]|1[0-2]):([0-5]\d) (AM|PM)$/;

/** Time-of-day string in `HH:MM` (24h, default) or `HH:MM AM/PM` (12h) format, validating hour/minute ranges. */
export const validateTime = (value: string, format: '24h' | '12h' = '24h'): boolean =>
    format === '12h' ? REGEX_TIME_12H.test(value) : REGEX_TIME_24H.test(value);
