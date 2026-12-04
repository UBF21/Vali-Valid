/** How blocking a validation failure is. `'error'` (the default when omitted — every pre-existing
 * `.refine()`/built-in check behaves exactly as before) fails the parse. `'warning'`/`'info'`
 * still produce a reported `Issue`, but never flip a `safeParse()`/`safeParseAsync()` result to
 * `success: false` — see `ValiValidError.warnings`/`SafeParseResult`'s `warnings` field. Modeled
 * on FluentValidation-style `.WithSeverity()`: e.g. "password is weak" (warning) vs "password too
 * short" (error) on the same field. */
export type Severity = 'error' | 'warning' | 'info';

/** A single validation failure. `code` identifies the rule that failed (e.g. `'too_small'`,
 * `'invalid_type'`), `message` is the resolved, locale-aware display string, `unionErrors` is
 * populated only for `invalid_union` issues — one issue list per union member that was tried —
 * and `severity` (defaults to `'error'` when omitted) controls whether this issue blocks the
 * parse; see `Severity`. */
export interface Issue {
  path: (string | number)[];
  code: string;
  message: string;
  params?: Record<string, unknown>;
  unionErrors?: Issue[][];
  severity?: Severity;
}

/** `true` if `issues` contains at least one blocking (`'error'`-severity, or severity omitted)
 * issue — the single choke point every "is this parse actually invalid" decision in the codebase
 * goes through, so `'warning'`/`'info'` issues are collected but never block on their own. */
export function hasBlockingIssues(issues: Issue[]): boolean {
  return issues.some((i) => (i.severity ?? 'error') === 'error');
}

/** Internal structural result every `Schema._parse()` returns (or resolves to, if async) — not
 * the public return type of `.parse()`/`.safeParse()`, see `SafeParseResult` for that. `'invalid'`
 * carries no value: the actual `Issue[]` lives on the `ParseContext` threaded through the call,
 * not on this result. */
export type ParseResult<T> =
  | { status: 'valid'; value: T }
  | { status: 'invalid' };

/** Wraps `value` as a successful `ParseResult` — the one place every schema's `_parse()` builds a
 * `'valid'` result, so the shape only needs to change in one place. */
export function valid<T>(value: T): ParseResult<T> {
  return { status: 'valid', value };
}

/** Shared singleton for a failing `ParseResult` — safe to reuse since it carries no value, unlike
 * `valid()`'s result which must be constructed fresh per call. */
export const INVALID: ParseResult<never> = { status: 'invalid' };

/** Sentinel returned by a `transform` callback to signal abort-without-value. */
export const ABORT = Symbol('vali-valid.ABORT');

/** Public, discriminated result returned by `.safeParse()`/`.safeParseAsync()` — never throws,
 * check `success` to narrow. `warnings` (present only when at least one `'warning'`/`'info'`
 * severity issue was collected) rides along on the success branch since those issues never flip
 * `success` to `false`; see `Severity`. */
export type SafeParseResult<T> =
  | { success: true; data: T; warnings?: Issue[] }
  | { success: false; error: import('./error').ValiValidError };

/** Per-call overrides accepted by `.safeParse()`/`.safeParseAsync()` (and threaded through
 * `createRootContext()` to every nested schema in the same parse call). */
export interface ParseOptions {
  /** `'all'` (default) collects every failing check; `'firstError'` stops at the first one per schema. */
  criteriaMode?: 'all' | 'firstError';
  /** Overrides the global i18n locale for this parse call only. */
  locale?: string;
  /** Restricts which `.refine()`/`.superRefine()`/`.check()` calls actually run, by the `ruleSet`
   * tag passed to `{ ruleSet: '...' }` at the time each was chained onto a schema (e.g.
   * `.refine(fn, msg, { ruleSet: 'step2' })`). A CHECK WITH NO `ruleSet` TAG ALWAYS RUNS,
   * regardless of this option — only explicitly tagged checks are ever skipped, and only when
   * none of their tags appear here. Omitted (the default) runs every check, tagged or not — the
   * existing behavior of every schema written before this option existed. Useful for a multi-step
   * wizard or a partial-update endpoint that needs a DIFFERENT subset of a field's own rules
   * active per step/request, without maintaining separate schema instances; for skipping whole
   * FIELDS of an object (not a subset of one field's rules), use `.pick()`/`.omit()`/`.partial()`
   * instead — they already cover that case and this option is not a replacement for them. */
  ruleSets?: string[];
}

/** Short, human-readable name for `invalid_type` issues' `received` param. */
export function describeReceivedType(value: unknown): string {
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  if (Array.isArray(value)) return 'array';
  if (value instanceof Date) return 'date';
  if (value instanceof Map) return 'map';
  if (value instanceof Set) return 'set';
  return typeof value;
}

/** Transpiled-async-helper call signatures that survive common downleveling toolchains: esbuild's
 * `__async` (used by Angular's esbuild builder when the compile target doesn't support native
 * `async`/`await`), TypeScript's `__awaiter`, and Babel's `_asyncToGenerator`. A native `async`
 * function always compiles its own body through exactly one of these (there is no other way to
 * lower `await` to pre-ES2017 targets), so a match here is as reliable as the `AsyncFunction` tag
 * — it's just reading the same fact from the compiled source instead of from the runtime type. */
const TRANSPILED_ASYNC_PATTERN = /\b(__async|__awaiter|_asyncToGenerator)\s*\(/;

/** Detects whether `fn` is (or was) an `async` function — used by every async-callback entry
 * point in this codebase (`.refine()`, `.superRefine()`, `.when()`'s `is`, `.default()`'s factory,
 * `.preprocess()`'s `fn`) to decide whether to route through the async parse path and set
 * `_hasAsyncFlag`.
 *
 * `fn.constructor.name === 'AsyncFunction'` alone is NOT enough: build tools that downlevel
 * `async`/`await` for an older target (confirmed with Angular's esbuild-based builder, and the
 * same applies to TypeScript's `target` option or Babel) rewrite a native async function into a
 * plain function wrapping a generator-driven scheduler helper — the `AsyncFunction` tag is gone
 * by the time this code ever sees the function, even though it still returns a `Promise` at
 * runtime. Without this fallback, `_hasAsyncFlag` silently stays `false` for such a function: the
 * schema reports itself as sync, callers pick the sync parse path, and the mismatch later surfaces
 * as "Async check reached the sync runChecks()" — or, worse, is swallowed entirely by a caller
 * that doesn't expect a sync validator to ever throw (this is exactly what was found validating
 * `vali-valid-angular` against a real Angular app: `.refine(async fn)` fields were silently never
 * validated because Angular's build downleveled the async callback). */
export function isAsyncFunction(fn: unknown): boolean {
  if (typeof fn !== 'function') return false;
  if ((fn as { constructor: { name: string } }).constructor.name === 'AsyncFunction') return true;
  return TRANSPILED_ASYNC_PATTERN.test(Function.prototype.toString.call(fn));
}
