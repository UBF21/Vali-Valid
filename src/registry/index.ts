import { RULE_REGISTRY, type RuleEntry } from './rule-registry';

/**
 * Registers a custom synchronous validator under `name`, making it callable via
 * `.check(name, ...args)` on any schema. Overwrites any existing entry with the same name
 * (including built-ins), so pick names that won't collide with library-reserved ones.
 *
 * `group` is informational only (see `RuleEntry`) — it does not restrict usage to a schema type.
 *
 * @example
 * ```ts
 * // Custom business-rule validator: company-specific employee ID format (e.g. "ACME-00123")
 * registerValidator('employeeId', {
 *   fn: (value) => typeof value === 'string' && /^ACME-\d{5}$/.test(value),
 *   group: 'string',
 * });
 *
 * string().check('employeeId', 'Must be a valid employee ID');
 * ```
 */
export function registerValidator(name: string, entry: Omit<RuleEntry, 'asyncFn'> & { fn: NonNullable<RuleEntry['fn']> }): void {
  RULE_REGISTRY.set(name, entry);
}

/**
 * Same as `registerValidator`, but for validators that need to await something (a DB lookup,
 * an API call, etc.). Any schema that `.check()`s a rule registered this way becomes
 * async-only: calling `.parse()`/`.safeParse()` on it throws — use `.parseAsync()`/
 * `.safeParseAsync()` instead.
 */
export function registerValidatorAsync(name: string, entry: Omit<RuleEntry, 'fn'> & { asyncFn: NonNullable<RuleEntry['asyncFn']> }): void {
  RULE_REGISTRY.set(name, entry);
}

export { RULE_REGISTRY } from './rule-registry';
export type { RuleEntry } from './rule-registry';

/**
 * Type augmentation point for `.check()` autocomplete. Consumers extend this via:
 * ```ts
 * declare module 'vali-valid' { interface CustomValidators { CPF: true } }
 * ```
 */
export interface CustomValidators {}
