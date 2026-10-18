/** A single validation failure. `code` identifies the rule that failed (e.g. `'too_small'`,
 * `'invalid_type'`), `message` is the resolved, locale-aware display string, and `unionErrors` is
 * populated only for `invalid_union` issues — one issue list per union member that was tried. */
export interface Issue {
  path: (string | number)[];
  code: string;
  message: string;
  params?: Record<string, unknown>;
  unionErrors?: Issue[][];
}

export type ParseResult<T> =
  | { status: 'valid'; value: T }
  | { status: 'invalid' };

export function valid<T>(value: T): ParseResult<T> {
  return { status: 'valid', value };
}

export const INVALID: ParseResult<never> = { status: 'invalid' };

/** Sentinel returned by a `transform` callback to signal abort-without-value. */
export const ABORT = Symbol('vali-valid.ABORT');

export type SafeParseResult<T> =
  | { success: true; data: T }
  | { success: false; error: import('./error').ValiValidError };

export interface ParseOptions {
  /** `'all'` (default) collects every failing check; `'firstError'` stops at the first one per schema. */
  criteriaMode?: 'all' | 'firstError';
  /** Overrides the global i18n locale for this parse call only. */
  locale?: string;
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
