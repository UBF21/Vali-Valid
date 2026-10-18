// Predicates ported unchanged from v3 `src/constants/index.ts` — same algorithms.
// Do not reimplement — any change here must mirror a change in the v3 source.

/** `min <= value <= max` (both bounds inclusive). */
export const validateNumberRange = (value: number, min: number, max: number): boolean =>
    typeof value === 'number' && value >= min && value <= max;

/** `value > 0`. Zero is NOT positive. */
export const validateNumberPositive = (value: number): boolean => value > 0;

/** `value < 0`. Zero is NOT negative. */
export const validateNumberNegative = (value: number): boolean => value < 0;

/** `value` is a number and an integer (`Number.isInteger`) — rejects `NaN`/`Infinity`/decimals. */
export const validateInteger = (value: number): boolean =>
    typeof value === 'number' && Number.isInteger(value);

// Simple modulo (value % multiple === 0) cannot be used for decimals because of IEEE 754
// floating-point representation errors — e.g. 0.3 % 0.1 evaluates to ~5.55e-17, not 0.
// Rounding to a high (but finite) precision eliminates that noise.
export const validateMultipleOf = (value: number, multiple: number): boolean =>
    typeof value === 'number' && multiple !== 0 &&
    Math.round((value / multiple) * 1e10) % 1e10 === 0;

/** `Number(value) > n`. Coerces `value` with `Number(...)` first, so non-numeric input becomes
 * `NaN` and always fails (never throws). */
export const validateGreaterThan = (value: any, n: number): boolean => Number(value) > n;

/** `Number(value) < n`. Same `Number(...)` coercion caveat as `validateGreaterThan`. */
export const validateLessThan = (value: any, n: number): boolean => Number(value) < n;

/** Number of digits after the decimal point is `<= n`. Rounds to 15 significant digits first to
 * absorb IEEE 754 float noise before counting decimal digits, so e.g. `0.1 + 0.2` (which is
 * `0.30000000000000004` in raw float) is treated as 1 decimal place, not 17. */
export const validatePrecision = (value: any, n: number): boolean => {
    const normalized = typeof value === 'number' ? parseFloat(value.toPrecision(15)) : value;
    const str = String(normalized);
    const dotIndex = str.indexOf('.');
    if (dotIndex === -1) return true;
    return str.length - dotIndex - 1 <= n;
};

/** Coerces with `Number(...)` and checks it's finite (rejects `NaN`/`Infinity`/`-Infinity`). */
export const validateFinite = (v: any): boolean => Number.isFinite(Number(v));

/** Valid TCP/UDP port number: integer in `0-65535` inclusive, after `Number(...)` coercion. */
export const validatePort = (v: any): boolean => { const n = Number(v); return Number.isInteger(n) && n >= 0 && n <= 65535; };

/** `Number(v) >= n`. Same `Number(...)` coercion caveat as `validateGreaterThan`. */
export const validateGreaterThanOrEqual = (v: any, n: number): boolean => Number(v) >= n;

/** `Number(v) <= n`. Same `Number(...)` coercion caveat as `validateGreaterThan`. */
export const validateLessThanOrEqual = (v: any, n: number): boolean => Number(v) <= n;
