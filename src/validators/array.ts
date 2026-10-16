// Ported verbatim from v3 `src/constants/index.ts` (array-level predicates only).
// `validateArrayUnique` reproduces a known pre-existing v3 quirk (NaN/null handling via
// JSON.stringify key comparison) — not fixed here, see task-17-report.md.

export const validateArrayMinLength = (value: any, n: number): boolean =>
    Array.isArray(value) && value.length >= n;

export const validateArrayMaxLength = (value: any, n: number): boolean =>
    Array.isArray(value) && value.length <= n;

export const validateArrayUnique = (value: any): boolean => {
    if (!Array.isArray(value)) return false;
    const seen: string[] = [];
    for (const item of value) {
        const key = JSON.stringify(item);
        if (seen.includes(key)) return false;
        seen.push(key);
    }
    return true;
};

export const validateArrayContains = (value: any, item: any): boolean =>
    Array.isArray(value) && value.includes(item);

export const validateArrayExactLength = (v: any, n: number): boolean => Array.isArray(v) && v.length === n;
