export interface RuleEntry {
  fn?: (value: unknown, ...args: any[]) => boolean;
  asyncFn?: (value: unknown, ...args: any[]) => Promise<boolean>;
  group?: 'string' | 'number' | 'date' | 'array' | 'any';
}
export const RULE_REGISTRY = new Map<string, RuleEntry>();
