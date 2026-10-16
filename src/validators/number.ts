// Predicates ported unchanged from v3 `src/constants/index.ts` — same algorithms.
// Do not reimplement — any change here must mirror a change in the v3 source.

export const validateNumberRange = (value: number, min: number, max: number): boolean =>
    typeof value === 'number' && value >= min && value <= max;

export const validateNumberPositive = (value: number): boolean => value > 0;

export const validateNumberNegative = (value: number): boolean => value < 0;

export const validateInteger = (value: number): boolean =>
    typeof value === 'number' && Number.isInteger(value);

// Simple modulo (value % multiple === 0) cannot be used for decimals because of IEEE 754
// floating-point representation errors — e.g. 0.3 % 0.1 evaluates to ~5.55e-17, not 0.
// Rounding to a high (but finite) precision eliminates that noise.
export const validateMultipleOf = (value: number, multiple: number): boolean =>
    typeof value === 'number' && multiple !== 0 &&
    Math.round((value / multiple) * 1e10) % 1e10 === 0;

export const validateGreaterThan = (value: any, n: number): boolean => Number(value) > n;

export const validateLessThan = (value: any, n: number): boolean => Number(value) < n;

export const validatePrecision = (value: any, n: number): boolean => {
    const normalized = typeof value === 'number' ? parseFloat(value.toPrecision(15)) : value;
    const str = String(normalized);
    const dotIndex = str.indexOf('.');
    if (dotIndex === -1) return true;
    return str.length - dotIndex - 1 <= n;
};

export const validateFinite = (v: any): boolean => Number.isFinite(Number(v));

export const validatePort = (v: any): boolean => { const n = Number(v); return Number.isInteger(n) && n >= 0 && n <= 65535; };

export const validateGreaterThanOrEqual = (v: any, n: number): boolean => Number(v) >= n;

export const validateLessThanOrEqual = (v: any, n: number): boolean => Number(v) <= n;
