import { object, type Shape } from '../schemas/object';
import { string } from '../schemas/string';

/** Minimal v3-shaped builder — covers the common chain subset, backed by StringSchema under the hood. */
export class RuleBuilder {
  private inner = string();
  required(msg?: string) { this.inner = this.inner.required(msg); return this; }
  email(msg?: string) { this.inner = this.inner.email(msg); return this; }
  minLength(n: number, msg?: string) { this.inner = this.inner.minLength(n, msg); return this; }
  maxLength(n: number, msg?: string) { this.inner = this.inner.maxLength(n, msg); return this; }
  build() { return this.inner; }
}
export function rule(): RuleBuilder { return new RuleBuilder(); }

type V3Config<T> = { field: keyof T; validations: ReturnType<RuleBuilder['build']> };

/** Minimal v3-shaped engine — covers validateSync/validateFieldSync, backed by ObjectSchema. */
export class ValiValid<T extends Record<string, any>> {
  private schema;
  constructor(configs: V3Config<T>[]) {
    const shape: Shape = {};
    for (const c of configs) shape[String(c.field)] = c.validations;
    this.schema = object(shape);
  }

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

  validateFieldSync(field: keyof T, value: unknown): string[] | null {
    const result = this.schema.safeParse({ [field]: value } as any);
    if (result.success) return null;
    return result.error.flatten()[String(field)] ?? null;
  }
}
