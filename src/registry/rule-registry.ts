/**
 * Shape of an entry in the global validator registry. Populated via `registerValidator`
 * (sync) / `registerValidatorAsync` (async) — never construct or insert this directly.
 */
export interface RuleEntry {
  /** Sync predicate: `(value, ...ruleArgs) => boolean`. Mutually exclusive with `asyncFn`. */
  fn?: (value: unknown, ...args: any[]) => boolean;
  /** Async predicate: `(value, ...ruleArgs) => Promise<boolean>`. Mutually exclusive with `fn`. */
  asyncFn?: (value: unknown, ...args: any[]) => Promise<boolean>;
  /**
   * Informational tag for which schema type the rule is meant to attach to (e.g. for
   * documentation/tooling). NOT currently read or enforced anywhere in the engine — setting
   * it does not restrict which schema `.check()` can call this rule from.
   */
  group?: 'string' | 'number' | 'date' | 'array' | 'any';
}

/** Global map of rule name -> `RuleEntry`, shared by every `ValiValid`/schema instance in the process. */
export const RULE_REGISTRY = new Map<string, RuleEntry>();
