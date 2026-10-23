import type { Issue, ParseOptions, Severity } from './types';
import { getMessageForLocale, getLocale } from '../i18n/index';
import type { Locale } from '../i18n/index';

/**
 * Max recursion depth for `lazy()`-based recursive schemas, incremented in `LazySchema._parse()`
 * before each recursive resolve-and-parse. Chosen as a safe floor well below the empirically
 * observed stack-overflow range (~1000-5000, shape-dependent) — see post-ship audit fix 3.
 */
export const MAX_PARSE_DEPTH = 1000;

/** Mutable state threaded through a single `parse()`/`parseAsync()` call, shared by every nested
 * schema involved (object fields, array elements, union members, ...). */
export interface ParseContext {
  /** Current path from the root value to whatever is being parsed right now, e.g. `['address', 'zip']`. */
  path: (string | number)[];
  /** The immediate parent container's value (e.g. the object a field belongs to), if any. */
  parent: unknown;
  /** The original top-level input passed to `parse()`/`safeParse()`/etc. */
  root: unknown;
  /** Accumulated validation issues for this parse call. */
  issues: Issue[];
  /** `'all'` collects every issue; `'firstError'` stops at the first failing check per schema. */
  criteriaMode: 'all' | 'firstError';
  locale: string | undefined;
  /** See `ParseOptions.ruleSets` — `undefined` (the default) means "run every check." */
  ruleSets: string[] | undefined;
  async: boolean;
  /** Current `lazy()` recursion depth — see `MAX_PARSE_DEPTH`. */
  depth: number;
  /** Records a validation issue at the current `path` (or an explicit override), resolving its
   * message via i18n unless `message` is given explicitly. */
  addIssue(partial: { code: string; message?: string; params?: Record<string, unknown>; path?: (string | number)[]; unionErrors?: Issue[][]; severity?: Severity }): void;
}

/** Creates a fresh `ParseContext` for a top-level `parse()`/`safeParse()`/`parseAsync()`/
 * `safeParseAsync()` call, rooted at `root`. */
export function createRootContext(root: unknown, options?: ParseOptions, isAsync = false): ParseContext {
  const issues: Issue[] = [];
  const ctx: ParseContext = {
    path: [],
    parent: undefined,
    root,
    issues,
    criteriaMode: options?.criteriaMode ?? 'all',
    locale: options?.locale,
    ruleSets: options?.ruleSets,
    async: isAsync,
    depth: 0,
    addIssue(partial) {
      const locale = (ctx.locale ?? getLocale()) as Locale;
      const message = partial.message ?? getMessageForLocale(partial.code, locale, partial.params ?? {});
      issues.push({
        path: partial.path ?? [...ctx.path],
        code: partial.code,
        message,
        params: partial.params,
        unionErrors: partial.unionErrors,
        severity: partial.severity,
      });
    },
  };
  return ctx;
}

/** Runs `fn` with `segment` pushed onto `ctx.path`, always popping afterward (even on throw). */
export function withPathSegment<T>(ctx: ParseContext, segment: string | number, fn: () => T): T {
  ctx.path.push(segment);
  try {
    return fn();
  } finally {
    ctx.path.pop();
  }
}
