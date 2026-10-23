import type { Issue } from './types';

/** Shared by `ValiValidError.flatten()`/`.flattenWarnings()` and `flattenWarnings()` (the
 * standalone function below, for a SUCCESS result's `warnings`, which has no `ValiValidError` to
 * hang a method off) — groups `issues` into `{ <serialized path>: string[] }`. */
export function flattenIssues(issues: Issue[]): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const issue of issues) {
    const key = issue.path.map((seg, i) => (typeof seg === 'number' ? `[${seg}]` : i === 0 ? String(seg) : `.${seg}`)).join('');
    (out[key] ??= []).push(issue.message);
  }
  return out;
}

/** Thrown by `parse()`/`parseAsync()` (and carried as `.error` by `safeParse()`/`safeParseAsync()`)
 * when input fails validation. Carries every collected `Issue`, plus two helpers (`flatten()`/
 * `format()`) to reshape them for display in forms/UIs. */
export class ValiValidError extends Error {
  issues: Issue[];
  input?: unknown;

  constructor(issues: Issue[], input?: unknown) {
    super(issues[0]?.message ?? 'Validation failed');
    this.name = 'ValiValidError';
    this.issues = issues;
    this.input = input;
  }

  /** The subset of `issues` with a non-`'error'` severity (`'warning'`/`'info'`) — these are
   * reported but, on their own, never cause a parse to fail; a `ValiValidError` only exists at
   * all if at least one OTHER issue in `issues` is blocking (`'error'`, or severity omitted). */
  get warnings(): Issue[] {
    return this.issues.filter((i) => i.severity && i.severity !== 'error');
  }

  /** Flat map keyed by serialized path — for forms: `{ 'address.zip': ['...'] }`. Blocking
   * (`'error'`-severity, or severity omitted) issues only — a `'warning'`/`'info'` issue mixed
   * onto the same field never appears here; call `.flattenWarnings()` for those. */
  flatten(): Record<string, string[]> {
    return flattenIssues(this.issues.filter((i) => !i.severity || i.severity === 'error'));
  }

  /** Same grouping as `.flatten()`, but for the `'warning'`/`'info'`-severity subset only (same
   * set `.warnings` returns, just grouped by field instead of as a flat list). */
  flattenWarnings(): Record<string, string[]> {
    return flattenIssues(this.warnings);
  }

  /** Nested tree mirroring the schema shape. Each node's own issues live under `_errors`. */
  format(): Record<string, any> {
    const root: Record<string, any> = {};
    for (const issue of this.issues) {
      if (issue.path.length === 0) {
        (root._errors ??= []).push(issue.message);
        continue;
      }

      let node = root;
      // Traverse all but the last segment
      for (let i = 0; i < issue.path.length - 1; i++) {
        const seg = issue.path[i];
        node[seg] ??= {};
        node = node[seg];
      }

      // Add error to the last segment
      const lastSeg = issue.path[issue.path.length - 1];
      node[lastSeg] ??= {};
      (node[lastSeg]._errors ??= []).push(issue.message);
    }
    return root;
  }
}
