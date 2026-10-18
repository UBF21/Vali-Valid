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

const REGEX_TIME_24H = /^([01]\d|2[0-3]):([0-5]\d)$/;
const REGEX_TIME_12H = /^(0[1-9]|1[0-2]):([0-5]\d) (AM|PM)$/;

/** Time-of-day string in `HH:MM` (24h, default) or `HH:MM AM/PM` (12h) format, validating hour/minute ranges. */
export const validateTime = (value: string, format: '24h' | '12h' = '24h'): boolean =>
    format === '12h' ? REGEX_TIME_12H.test(value) : REGEX_TIME_24H.test(value);
