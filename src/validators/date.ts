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

/** `value` represents a birthdate at least `years` years ago (as of now) — i.e. "age >= years". */
export const validateMinAge = (value: Date, years: number): boolean => {
    if (isNaN(value.getTime())) return false;
    const cutoff = new Date();
    cutoff.setFullYear(cutoff.getFullYear() - years);
    return value <= cutoff;
};

/** `value` represents a birthdate at most `years` years ago (as of now) — i.e. "age <= years". */
export const validateMaxAge = (value: Date, years: number): boolean => {
    if (isNaN(value.getTime())) return false;
    const cutoff = new Date();
    cutoff.setFullYear(cutoff.getFullYear() - years);
    return value >= cutoff;
};

/** `from <= value <= to`. `false` if any of the three is an invalid `Date`. */
export const validateDateBetween = (value: Date, from: Date, to: Date): boolean => {
    if (isNaN(value.getTime()) || isNaN(from.getTime()) || isNaN(to.getTime())) return false;
    return value >= from && value <= to;
};

/** `value` falls on Monday-Friday (local time). */
export const validateIsWeekday = (value: Date): boolean => {
    if (isNaN(value.getTime())) return false;
    const day = value.getDay();
    return day !== 0 && day !== 6;
};

/** `value` falls on Saturday or Sunday (local time). */
export const validateIsWeekend = (value: Date): boolean => {
    if (isNaN(value.getTime())) return false;
    const day = value.getDay();
    return day === 0 || day === 6;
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

/** `value` falls on today's calendar date (local time) — not a 24h rolling window. */
export const validateIsToday = (value: Date): boolean => {
    if (isNaN(value.getTime())) return false;
    const now = new Date();
    return value.getFullYear() === now.getFullYear() && value.getMonth() === now.getMonth() && value.getDate() === now.getDate();
};

const REGEX_TIME_24H = /^([01]\d|2[0-3]):([0-5]\d)$/;
const REGEX_TIME_12H = /^(0[1-9]|1[0-2]):([0-5]\d) (AM|PM)$/;

/** Time-of-day string in `HH:MM` (24h, default) or `HH:MM AM/PM` (12h) format, validating hour/minute ranges. */
export const validateTime = (value: string, format: '24h' | '12h' = '24h'): boolean =>
    format === '12h' ? REGEX_TIME_12H.test(value) : REGEX_TIME_24H.test(value);
