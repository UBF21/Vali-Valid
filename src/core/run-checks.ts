import type { ParseContext } from './context';
import type { Check } from './schema';

/** Shared by `runChecks()`/`runChecksAsync()`: records a failing check's issue (unless it's a
 * `superRefine`, which reports through `ctx` itself) and decides whether it blocks. A
 * `superRefine` check's own `!ok` already means "pushed at least one error-severity issue" (see
 * `schema.ts`'s `runSuperRefine()`) — every other check's blocking-ness comes from its own
 * declared `severity` (defaults to `'error'`). Returns `true` if this failure should flip
 * `runChecks()`'s `allOk` to `false` (and, in `firstError` mode, stop the loop). */
function reportFailure(check: Check, ctx: ParseContext): boolean {
  if (check.code === 'superRefine') return true; // issue(s) already added by the user's fn
  const severity = check.severity ?? 'error';
  ctx.addIssue({ code: check.code, message: check.msg, params: check.params, severity });
  return severity === 'error';
}

/** `true` if `check` should be SKIPPED ENTIRELY (never even invoked) for `ctx.ruleSets` — see
 * `ParseOptions.ruleSets`'s doc for the "untagged checks always run" convention. */
function isExcludedByRuleSets(check: Check, ctx: ParseContext): boolean {
  if (!ctx.ruleSets || !check.ruleSet) return false;
  const tags = Array.isArray(check.ruleSet) ? check.ruleSet : [check.ruleSet];
  return !tags.some((tag) => ctx.ruleSets!.includes(tag));
}

/**
 * Runs every check against `value`, reporting issues via `ctx.addIssue` for any that fail —
 * except `superRefine` checks, which report through `ctx` themselves (see schema.ts comment).
 * Honors `ctx.criteriaMode === 'firstError'` by stopping at the first BLOCKING failing check — a
 * `'warning'`/`'info'`-severity failure is still recorded but never stops the loop on its own.
 * Returns `true` if no check produced a blocking (error-severity) failure.
 */
export function runChecks(checks: Check[], value: unknown, ctx: ParseContext): boolean {
  let allOk = true;
  for (const check of checks) {
    if (isExcludedByRuleSets(check, ctx)) continue;
    const ok = check.validate(value, ctx);
    if (ok instanceof Promise) {
      throw new Error('[vali-valid] Async check reached the sync runChecks(); use runChecksAsync().');
    }
    if (!ok && reportFailure(check, ctx)) {
      allOk = false;
      if (ctx.criteriaMode === 'firstError') return false;
    }
  }
  return allOk;
}

/** Async counterpart to `runChecks()` — same semantics, but `await`s each check SEQUENTIALLY
 * (not `Promise.all`) to honor `criteriaMode: 'firstError'`'s short-circuit and keep issue order
 * deterministic. A check that throws (not just returns `false`) propagates as a rejected
 * `Promise` — deliberately NOT caught here, see `src/server/core.ts`'s `validateSources()` for
 * why that distinction (a real exception vs. a reported invalid) matters to callers. */
export async function runChecksAsync(checks: Check[], value: unknown, ctx: ParseContext): Promise<boolean> {
  let allOk = true;
  for (const check of checks) {
    if (isExcludedByRuleSets(check, ctx)) continue;
    const ok = await check.validate(value, ctx);
    if (!ok && reportFailure(check, ctx)) {
      allOk = false;
      if (ctx.criteriaMode === 'firstError') return false;
    }
  }
  return allOk;
}
