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
  criteriaMode?: 'all' | 'firstError';
  locale?: string;
}
