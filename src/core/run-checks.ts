import type { ParseContext } from './context';
import type { Check } from './schema';

/**
 * Runs every check against `value`, reporting issues via `ctx.addIssue` for any that fail —
 * except `superRefine` checks, which report through `ctx` themselves (see schema.ts comment).
 * Honors `ctx.criteriaMode === 'firstError'` by stopping at the first failing check.
 * Returns `true` if every check passed.
 */
export function runChecks(checks: Check[], value: unknown, ctx: ParseContext): boolean {
  let allOk = true;
  for (const check of checks) {
    const ok = check.validate(value, ctx);
    if (ok instanceof Promise) {
      throw new Error('[vali-valid] Async check reached the sync runChecks(); use runChecksAsync().');
    }
    if (!ok) {
      allOk = false;
      if (check.code !== 'superRefine') {
        ctx.addIssue({ code: check.code, message: check.msg, params: check.params });
      }
      if (ctx.criteriaMode === 'firstError') return false;
    }
  }
  return allOk;
}

export async function runChecksAsync(checks: Check[], value: unknown, ctx: ParseContext): Promise<boolean> {
  let allOk = true;
  for (const check of checks) {
    const ok = await check.validate(value, ctx);
    if (!ok) {
      allOk = false;
      if (check.code !== 'superRefine') {
        ctx.addIssue({ code: check.code, message: check.msg, params: check.params });
      }
      if (ctx.criteriaMode === 'firstError') return false;
    }
  }
  return allOk;
}
