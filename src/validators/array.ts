// Ported verbatim from v3 `src/constants/index.ts` (array-level predicates only).
// `validateArrayUnique` reproduces a known pre-existing v3 quirk (NaN/null handling via
// JSON.stringify key comparison) — not fixed here, see task-17-report.md.

/** `value` is an array with `length >= n`. */
export const validateArrayMinLength = (value: any, n: number): boolean =>
    Array.isArray(value) && value.length >= n;

/** `value` is an array with `length <= n`. */
export const validateArrayMaxLength = (value: any, n: number): boolean =>
    Array.isArray(value) && value.length <= n;

/** All elements are unique, compared by `JSON.stringify(item)` equality (structural, not
 * reference, equality for objects/arrays). Known v3 quirk kept verbatim for parity: `NaN` and
 * `undefined` elements serialize to the literal strings `"NaN"`/`undefined` (which `JSON.stringify`
 * drops from arrays as `null`), so e.g. `[NaN, NaN]` is treated as a duplicate pair even though
 * `NaN !== NaN`, and multiple `undefined` entries collapse the same way — not a bug fix target here. */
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

/** `value` is an array containing `item`, compared by `Array.prototype.includes` (`===`, with
 * `NaN` matching `NaN` via `SameValueZero`) — not a deep/structural equality check. */
export const validateArrayContains = (value: any, item: any): boolean =>
    Array.isArray(value) && value.includes(item);

/** `value` is an array with `length === n`. */
export const validateArrayExactLength = (v: any, n: number): boolean => Array.isArray(v) && v.length === n;
