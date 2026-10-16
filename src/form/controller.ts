import type { ObjectSchema, Shape } from '../schemas/object';
import type { SafeParseResult } from '../core/types';

export class FormController<S extends Shape> {
  private watchMap = new Map<string, string[]>();

  constructor(private schema: ObjectSchema<S>) {
    this.buildWatchMap();
  }

  private buildWatchMap(): void {
    const shape = (this.schema as unknown as { shape: Shape }).shape; // protected cross-instance read, intentional
    for (const fieldName of Object.keys(shape)) {
      this.registerWatchedFields(fieldName, shape[fieldName]);
    }
  }

  // Duck-type a `.when()`-wrapped schema by its unique `fields: string[]` property — the real
  // WhenSchema class is anonymous inside `createWhenSchema`'s closure (Task 23) and never
  // exported as a value, so `instanceof` isn't possible here.
  private registerWatchedFields(fieldName: string, fieldSchema: unknown): void {
    const watchedFields = (fieldSchema as { fields?: unknown }).fields;
    if (!Array.isArray(watchedFields)) return;
    for (const watched of watchedFields as string[]) {
      const watchers = this.watchMap.get(watched) ?? [];
      if (!watchers.includes(fieldName)) this.watchMap.set(watched, [...watchers, fieldName]);
    }
  }

  watchersOf(field: string): string[] {
    return this.watchMap.get(field) ?? [];
  }

  validateField(field: keyof S, value: unknown, allData: Record<string, unknown>): string[] | null {
    const result = this.schema.safeParse({ ...allData, [field]: value });
    if (result.success) return null;
    const key = String(field);
    const issues = result.error.issues.filter((i) => i.path[0] === key);
    return issues.length > 0 ? issues.map((i) => i.message) : null;
  }

  flatten(result: SafeParseResult<any>): Record<string, string[]> {
    if (result.success) return {};
    return result.error.flatten();
  }

  validateAll(data: Record<string, unknown>): SafeParseResult<any> {
    return this.schema.safeParse(data);
  }
}
