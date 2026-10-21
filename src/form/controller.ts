import type { ObjectSchema, Shape } from '../schemas/object';
import type { ParseOptions, SafeParseResult } from '../core/types';

/**
 * Integration surface for building a real-time form UI on top of an `ObjectSchema`. Wraps a
 * schema with per-field validation (`validateField`), cross-field dependency tracking
 * (`watchersOf`), whole-form validation (`validateAll`), and error-result shaping (`flatten`) —
 * the pieces a controlled-input form (React/Vue/etc. adapter) needs to validate as the user types
 * without re-deriving dependency tracking by hand.
 */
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

  /**
   * Use case: "when field `field` changes, which other fields' validation might now be stale and
   * need to be re-run?" Returns the names of every field whose schema is wrapped in `.when()`
   * depending on `field`. Call this after a field's value changes to know which sibling fields to
   * re-validate (e.g. `confirmPassword` depends on `password`, so `watchersOf('password')`
   * returns `['confirmPassword']`).
   */
  watchersOf(field: string): string[] {
    return this.watchMap.get(field) ?? [];
  }

  // Shared by validateField/validateFieldAsync: pulls just `field`'s messages out of a parse result.
  private fieldIssues(field: keyof S, result: SafeParseResult<any>): string[] | null {
    if (result.success) return null;
    const key = String(field);
    const issues = result.error.issues.filter((i) => i.path[0] === key);
    return issues.length > 0 ? issues.map((i) => i.message) : null;
  }

  /**
   * Validates a single field's new `value` against the full `allData` snapshot (needed because
   * `.when()`-dependent fields require sibling values to evaluate correctly), and returns just
   * that field's error messages. Intended for on-blur/on-change validation of one input at a
   * time without re-rendering the whole form's error state.
   * @returns `null` if the field is valid, otherwise its list of error messages.
   */
  validateField(field: keyof S, value: unknown, allData: Record<string, unknown>, options?: ParseOptions): string[] | null {
    const result = this.schema.safeParse({ ...allData, [field]: value }, options);
    return this.fieldIssues(field, result);
  }

  /**
   * Async counterpart of `validateField()` for schemas with async rules (`.refine(async fn)`,
   * `.superRefine(async fn)`, async `.check()`, etc.) — awaits `schema.safeParseAsync()` instead of
   * throwing the "use safeParseAsync()" guard a sync call would hit.
   * @returns `null` if the field is valid, otherwise its list of error messages.
   */
  async validateFieldAsync(
    field: keyof S,
    value: unknown,
    allData: Record<string, unknown>,
    options?: ParseOptions
  ): Promise<string[] | null> {
    const result = await this.schema.safeParseAsync({ ...allData, [field]: value }, options);
    return this.fieldIssues(field, result);
  }

  /**
   * Use case: converting a `safeParse`/`validateAll` result into the `{ fieldName: string[] }`
   * shape a form UI renders directly under each input. Returns `{}` on success, so callers can
   * unconditionally spread/assign it into error state without an extra success check.
   */
  flatten(result: SafeParseResult<any>): Record<string, string[]> {
    if (result.success) return {};
    return result.error.flatten();
  }

  /**
   * Validates the whole form's `data` at once — intended for submit-time validation (as opposed
   * to `validateField`'s per-input use case). Thin passthrough to `schema.safeParse()`; pass the
   * result to `flatten()` to get per-field error arrays.
   */
  validateAll(data: Record<string, unknown>, options?: ParseOptions): SafeParseResult<any> {
    return this.schema.safeParse(data, options);
  }

  /**
   * Async counterpart of `validateAll()` for schemas with async rules — awaits
   * `schema.safeParseAsync()` instead of throwing the "use safeParseAsync()" guard a sync call
   * would hit.
   */
  async validateAllAsync(data: Record<string, unknown>, options?: ParseOptions): Promise<SafeParseResult<any>> {
    return this.schema.safeParseAsync(data, options);
  }
}
