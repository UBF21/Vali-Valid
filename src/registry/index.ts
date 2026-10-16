import { RULE_REGISTRY, type RuleEntry } from './rule-registry';

export function registerValidator(name: string, entry: Omit<RuleEntry, 'asyncFn'> & { fn: NonNullable<RuleEntry['fn']> }): void {
  RULE_REGISTRY.set(name, entry);
}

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
