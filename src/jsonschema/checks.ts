import type { AnySchema } from '../core/schema';

export type Dialect = 'draft-7' | 'openapi-3';

export interface ConvertCtx {
  dialect: Dialect;
  /** `LazySchema` instances currently on the recursion stack — a re-entry means a genuine cycle
   * (no `$ref`/`$defs` support here, see `modifiers.ts`'s `lazyFragment()`). */
  seen: Set<AnySchema>;
}

export type Fragment = Record<string, unknown>;

// Check codes with a direct, lossless JSON Schema keyword — everything else lands in
// `x-vali-valid.checks` instead of being silently dropped or (worse) mapped to something wrong.
export const STRING_CHECK_MAP: Record<string, (params: any) => Fragment> = {
  minLength: (p) => ({ minLength: p.min }),
  maxLength: (p) => ({ maxLength: p.max }),
  exactLength: (p) => ({ minLength: p.n, maxLength: p.n }),
  email: () => ({ format: 'email' }),
  url: () => ({ format: 'uri' }),
  uuid: () => ({ format: 'uuid' }),
  ipv4: () => ({ format: 'ipv4' }),
  ipv6: () => ({ format: 'ipv6' }),
  // Flags are dropped — JSON Schema's `pattern` is a bare ECMA-262 regex source, no flags field.
  pattern: (p) => ({ pattern: p.pattern }),
};

export const NUMBER_CHECK_MAP: Record<string, (params: any) => Fragment> = {
  numberPositive: () => ({ exclusiveMinimum: 0 }),
  numberNegative: () => ({ exclusiveMaximum: 0 }),
  multipleOf: (p) => ({ multipleOf: p.n }),
  numberRange: (p) => ({ minimum: p.min, maximum: p.max }),
  greaterThan: (p) => ({ exclusiveMinimum: p.n }),
  lessThan: (p) => ({ exclusiveMaximum: p.n }),
  greaterThanOrEqual: (p) => ({ minimum: p.n }),
  lessThanOrEqual: (p) => ({ maximum: p.n }),
};

export const ARRAY_CHECK_MAP: Record<string, (params: any) => Fragment> = {
  arrayMinLength: (p) => ({ minItems: p.n }),
  arrayMaxLength: (p) => ({ maxItems: p.n }),
  arrayExactLength: (p) => ({ minItems: p.n, maxItems: p.n }),
  arrayUnique: () => ({ uniqueItems: true }),
  arrayContains: (p) => ({ contains: { const: p.needle } }),
};

export function applyChecks(schema: AnySchema, map: Record<string, (p: any) => Fragment>, fragment: Fragment, skipCodes?: Set<string>): void {
  const unmapped: Array<{ code: string; params?: unknown }> = [];
  for (const check of (schema as unknown as { _checks: Array<{ code: string; params?: unknown }> })._checks) {
    if (skipCodes?.has(check.code)) continue;
    const mapper = map[check.code];
    if (mapper) Object.assign(fragment, mapper(check.params ?? {}));
    else unmapped.push(check.params !== undefined ? { code: check.code, params: check.params } : { code: check.code });
  }
  if (unmapped.length > 0) {
    const existing = fragment['x-vali-valid'] as Record<string, unknown> | undefined;
    fragment['x-vali-valid'] = { ...existing, checks: unmapped };
  }
}

export function applyMeta(schema: AnySchema, fragment: Fragment): void {
  const meta = (schema as unknown as { _metaInfo: { description?: string; data?: Record<string, unknown> } })._metaInfo;
  if (meta.description) fragment.description = meta.description;
  if (meta.data) Object.assign(fragment, meta.data);
}

export function notRepresentable(kind: string, extra?: Fragment): Fragment {
  return { ...extra, 'x-vali-valid': { representable: false, kind } };
}

export function isOptionalLike(schema: AnySchema): boolean {
  const name = schema.constructor.name;
  return name === 'OptionalSchema' || name === 'NullishSchema' || name === 'DefaultSchema';
}

export function applyNullable(fragment: Fragment, dialect: Dialect): Fragment {
  if (dialect === 'openapi-3') return { ...fragment, nullable: true };
  if (typeof fragment.type === 'string') return { ...fragment, type: [fragment.type, 'null'] };
  if (Array.isArray(fragment.type)) return { ...fragment, type: [...fragment.type, 'null'] };
  return { anyOf: [fragment, { type: 'null' }] };
}
