import type { Issue, ParseOptions } from './types';
import { getMessageForLocale, getLocale } from '../i18n/index';
import type { Locale } from '../i18n/index';

export interface ParseContext {
  path: (string | number)[];
  parent: unknown;
  root: unknown;
  issues: Issue[];
  criteriaMode: 'all' | 'firstError';
  locale: string | undefined;
  async: boolean;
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
