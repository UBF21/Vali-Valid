import type { Issue, ParseOptions } from './types';
import { getMessageForLocale, getLocale } from '../i18n/index';
import type { Locale } from '../i18n/index';

/**
 * Max recursion depth for `lazy()`-based recursive schemas, incremented in `LazySchema._parse()`
 * before each recursive resolve-and-parse. Chosen as a safe floor well below the empirically
 * observed stack-overflow range (~1000-5000, shape-dependent) — see post-ship audit fix 3.
 */
export const MAX_PARSE_DEPTH = 1000;

export interface ParseContext {
  path: (string | number)[];
  parent: unknown;
  root: unknown;
  issues: Issue[];
  criteriaMode: 'all' | 'firstError';
  locale: string | undefined;
  async: boolean;
  depth: number;
  addIssue(partial: { code: string; message?: string; params?: Record<string, unknown>; path?: (string | number)[]; unionErrors?: Issue[][] }): void;
}

export function createRootContext(root: unknown, options?: ParseOptions, isAsync = false): ParseContext {
  const issues: Issue[] = [];
  const ctx: ParseContext = {
    path: [],
    parent: undefined,
    root,
    issues,
    criteriaMode: options?.criteriaMode ?? 'all',
    locale: options?.locale,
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
