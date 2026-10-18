import { object, type Shape } from '../schemas/object';
import { string } from '../schemas/string';

/**
 * Minimal v3-shaped builder — a transitional shim, NOT a full v3 reimplementation. Covers only
 * `required`/`email`/`minLength`/`maxLength`, backed by `StringSchema` under the hood. This
 * module is removed in v5; migrate call sites to the native v4 `string()`/`object()` builder API.
 * See `MIGRATION.md` for the full upgrade path.
 */
export class RuleBuilder {
  private inner = string();
  required(msg?: string) { this.inner = this.inner.required(msg); return this; }
  email(msg?: string) { this.inner = this.inner.email(msg); return this; }
  minLength(n: number, msg?: string) { this.inner = this.inner.minLength(n, msg); return this; }
  maxLength(n: number, msg?: string) { this.inner = this.inner.maxLength(n, msg); return this; }
  build() { return this.inner; }
}
/** Creates a new `RuleBuilder` — v3-compat entry point, same scope limit as the class doc above. */
export function rule(): RuleBuilder { return new RuleBuilder(); }

type V3Config<T> = { field: keyof T; validations: ReturnType<RuleBuilder['build']> };

/**
 * Minimal v3-shaped engine — a transitional shim covering `validateSync`/`validateFieldSync`
 * only, backed by `ObjectSchema`. NOT a full v3 reimplementation (no async validation, no
 * array-config legacy syntax beyond what `rule()` produces). Removed in v5 — see `MIGRATION.md`.
 */
export class ValiValid<T extends Record<string, any>> {
  private schema;
  constructor(configs: V3Config<T>[]) {
    const shape: Shape = {};
    for (const c of configs) shape[String(c.field)] = c.validations;
    this.schema = object(shape);
  }

  /** Validates all `fields` at once; returns a map of every field to its errors (`null` if valid). */
  validateSync(fields: T): Record<keyof T, string[] | null> {
    const result = this.schema.safeParse(fields);
    const out = {} as Record<keyof T, string[] | null>;
    if (result.success) {
      for (const key of Object.keys(fields)) out[key as keyof T] = null;
      return out;
    }
    const flat = result.error.flatten();
    for (const key of Object.keys(fields)) out[key as keyof T] = flat[key] ?? null;
    return out;
  }

  /** Validates one `field`'s `value` in isolation; returns its errors, or `null` if valid. */
  validateFieldSync(field: keyof T, value: unknown): string[] | null {
    const result = this.schema.safeParse({ [field]: value } as any);
    if (result.success) return null;
    return result.error.flatten()[String(field)] ?? null;
  }
}
