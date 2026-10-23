import type { ObjectSchema, Shape } from '../schemas/object';
import type { Issue, ParseOptions, SafeParseResult } from '../core/types';
import { flattenIssues } from '../core/error';

/**
 * Integration surface for building a real-time form UI on top of an `ObjectSchema`. Wraps a
 * schema with per-field validation (`validateField`), cross-field dependency tracking
 * (`watchersOf`), whole-form validation (`validateAll`), and error-result shaping (`flatten`) —
 * the pieces a controlled-input form (React/Vue/etc. adapter) needs to validate as the user types
 * without re-deriving dependency tracking by hand.
 */
export class FormController<S extends Shape> {
  private watchMap = new Map<string, string[]>();
  private scopedFieldSchemaCache = new Map<string, ObjectSchema<any> | null>();

  constructor(private schema: ObjectSchema<S>) {
    this.buildWatchMap();
  }

  // `validateField(WithWarnings)(Async)` used to re-`safeParse()` the ENTIRE object just to read
  // off one field's issues — correct (a `.when()`-dependent field needs its siblings' raw values,
  // available via `ctx.parent`), but it meant typing into any field awaited every OTHER field's
  // async checks too: one slow async validator anywhere in the form made every other field feel
  // laggy by that same amount (found via adversarial stress testing). Fix: `.pick([field])`
  // narrows the shape to just this field, so only ITS OWN checks run — `ObjectSchema._parse()`
  // sets `ctx.parent` to the full raw input object regardless of which keys are in `shape`, so
  // `.when()`/cross-field `.superRefine({ watches })` on that field still see its siblings.
  // Only safe when the ROOT schema has no object-level `.refine()`/`.superRefine()` of its own
  // (`_checks`, public for the same rollup-plugin-dts reason as `shape`/`_dependsOn` above) —
  // those run against the picked schema's OWN output (just this one field), not the full
  // sibling data, so narrowing would silently break a cross-field check declared at the object
  // level instead of per-field. Falls back to the original whole-object parse in that case.
  private scopedFieldSchema(field: keyof S): ObjectSchema<any> | null {
    const key = String(field);
    if (this.scopedFieldSchemaCache.has(key)) return this.scopedFieldSchemaCache.get(key)!;
    const rootChecks = (this.schema as unknown as { _checks: unknown[] })._checks;
    const scoped = rootChecks.length === 0 ? (this.schema.pick([field as never]) as ObjectSchema<any>).passthrough() : null;
    this.scopedFieldSchemaCache.set(key, scoped);
    return scoped;
  }

  private buildWatchMap(): void {
    const shape = (this.schema as unknown as { shape: Shape }).shape; // protected cross-instance read, intentional
    for (const fieldName of Object.keys(shape)) {
      this.registerWatchedFields(fieldName, shape[fieldName]);
    }
  }

  // `_dependsOn` (base `Schema` getter, `core/schema.ts`) covers both `.when()`'s watched
  // sibling(s) and any `.superRefine(fn, { watches })` declared directly on this field — before
  // `_dependsOn` existed, this only checked `.when()`'s own `fields` property via duck-typing, so
  // a hand-rolled cross-field `.superRefine()` was invisible to `watchersOf()` and never got
  // revalidated when its declared sibling changed.
  private registerWatchedFields(fieldName: string, fieldSchema: unknown): void {
    const watchedFields = (fieldSchema as { _dependsOn?: string[] })._dependsOn ?? [];
    for (const watched of watchedFields) {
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

  /**
   * Use case: a form UI wants to auto-render a label/placeholder/widget/order for `field` without
   * reaching into the schema's internal `shape`/`_metaInfo` directly. Returns whatever was passed
   * to that field's `.meta({...})` call (e.g. `.meta({ label: 'Email', widget: 'email' })`), or
   * `undefined` if the field never called `.meta()`. Field-level only — this does not read
   * `.describe()`'s separate `description` string; call `.meta({ description: '...' })` instead if
   * you want it exposed here too.
   */
  fieldMeta(field: keyof S): Record<string, unknown> | undefined {
    const shape = (this.schema as unknown as { shape: Shape }).shape;
    const fieldSchema = shape[field as string] as unknown as { _metaInfo?: { data?: Record<string, unknown> } };
    return fieldSchema._metaInfo?.data;
  }

  // Shared by validateArrayItem/validateArrayItemAsync: a `vv.array(x)` field's `.item` is the
  // per-element schema (public on `ArraySchema`, but type-only from `vali-valid` — no runtime
  // class to `instanceof`-check, same as `WhenSchema`/`ObjectSchema`). Duck-type on `.item` being
  // a schema (has `.safeParse`), not just present, since `SetSchema` also has a `.item` property
  // (same misdetection risk `vali-valid-angular`'s `isArraySchema` already guards against).
  private itemSchemaOf(field: keyof S): { safeParse: Function; safeParseAsync: Function } {
    const shape = (this.schema as unknown as { shape: Shape }).shape;
    const fieldSchema = shape[field as string] as unknown as { item?: unknown };
    const item = fieldSchema.item as { safeParse?: unknown; safeParseAsync?: unknown } | undefined;
    if (!item || typeof item.safeParse !== 'function') {
      throw new Error(`[vali-valid] Field "${String(field)}" is not a vv.array() field — validateArrayItem() needs an array schema.`);
    }
    return item as { safeParse: Function; safeParseAsync: Function };
  }

  /**
   * Validates a single array element against its item schema in isolation — e.g. live feedback
   * on one "add tag" input before it's pushed into the array — without re-running the whole
   * array's own checks (`.min()`/`.max()`/`.arrayUnique()`/etc.), which only need to see the full
   * array and so only make sense to check once the item is actually committed. Throws if `field`
   * isn't a `vv.array()` field. Use `validateArrayItemAsync()` if the item schema has async rules.
   * A `'warning'`/`'info'`-severity issue on this item is never included here (same split
   * `validateField()` makes) — use `validateArrayItemWithWarnings()` to get both.
   * @returns `null` if the item is valid, otherwise its list of error messages.
   */
  validateArrayItem(field: keyof S, value: unknown, options?: ParseOptions): string[] | null {
    return this.validateArrayItemWithWarnings(field, value, options).errors;
  }

  /** Async counterpart of `validateArrayItem()` for an item schema with async rules. */
  async validateArrayItemAsync(field: keyof S, value: unknown, options?: ParseOptions): Promise<string[] | null> {
    return (await this.validateArrayItemWithWarningsAsync(field, value, options)).errors;
  }

  // Shared by validateArrayItemWithWarnings(Async): splits an item-level result's issues by
  // severity — no field-path filter needed (unlike fieldIssuesSplit) since the item schema
  // parses the value in isolation, so every issue in the result already belongs to this item.
  private itemIssuesSplit(result: SafeParseResult<unknown>): { errors: string[] | null; warnings: string[] } {
    if (result.success) {
      return { errors: null, warnings: (result.warnings ?? []).map((i) => i.message) };
    }
    const errors = result.error.issues.filter((i) => !i.severity || i.severity === 'error').map((i) => i.message);
    const warnings = result.error.warnings.map((i) => i.message);
    return { errors: errors.length > 0 ? errors : null, warnings };
  }

  /**
   * Like `validateArrayItem()`, but returns this item's non-blocking (`'warning'`/`'info'`-
   * severity) messages alongside its blocking errors, from a single parse call — mirrors
   * `validateFieldWithWarnings()` for array items (previously the only way to see a warning-only
   * array item, e.g. one with no blocking error at all, was to re-parse and read `.warnings`
   * manually; `validateArrayItem()` alone returned `null`, indistinguishable from a fully clean
   * item). `warnings` is `[]` (never `null`) when there are none.
   */
  validateArrayItemWithWarnings(field: keyof S, value: unknown, options?: ParseOptions): { errors: string[] | null; warnings: string[] } {
    const result = this.itemSchemaOf(field).safeParse(value, options) as SafeParseResult<unknown>;
    return this.itemIssuesSplit(result);
  }

  /** Async counterpart of `validateArrayItemWithWarnings()`. */
  async validateArrayItemWithWarningsAsync(
    field: keyof S,
    value: unknown,
    options?: ParseOptions
  ): Promise<{ errors: string[] | null; warnings: string[] }> {
    const result = (await this.itemSchemaOf(field).safeParseAsync(value, options)) as SafeParseResult<unknown>;
    return this.itemIssuesSplit(result);
  }

  // Shared by validateField(Async)/validateFieldWithWarnings(Async): splits a parse result's
  // issues for `field` into blocking (`errors`) and non-blocking (`warnings`) messages. A SUCCESS
  // result still carries `warnings` (Severity's non-blocking issues ride along on success too —
  // see core/types.ts's SafeParseResult) — those are NOT discarded here, unlike the pre-v4.7.2
  // version of this method, which only ever looked at `result.error` and so was blind to any
  // warning that didn't also co-occur with a blocking error on the same parse.
  private fieldIssuesSplit(field: keyof S, result: SafeParseResult<any>): { errors: string[] | null; warnings: string[] } {
    const key = String(field);
    const forField = (issues: Issue[]) => issues.filter((i) => i.path[0] === key);
    if (result.success) {
      return { errors: null, warnings: forField(result.warnings ?? []).map((i) => i.message) };
    }
    const errors = forField(result.error.issues.filter((i) => !i.severity || i.severity === 'error')).map((i) => i.message);
    const warnings = forField(result.error.warnings).map((i) => i.message);
    return { errors: errors.length > 0 ? errors : null, warnings };
  }

  /**
   * Validates a single field's new `value` against the full `allData` snapshot (needed because
   * `.when()`-dependent fields require sibling values to evaluate correctly), and returns just
   * that field's error messages. Intended for on-blur/on-change validation of one input at a
   * time without re-rendering the whole form's error state. A `'warning'`/`'info'`-severity issue
   * on this field is never included here — use `validateFieldWithWarnings()` to get both in one
   * parse call.
   * @returns `null` if the field is valid, otherwise its list of error messages.
   */
  validateField(field: keyof S, value: unknown, allData: Record<string, unknown>, options?: ParseOptions): string[] | null {
    return this.validateFieldWithWarnings(field, value, allData, options).errors;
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
    return (await this.validateFieldWithWarningsAsync(field, value, allData, options)).errors;
  }

  /**
   * Like `validateField()`, but returns this field's non-blocking (`'warning'`/`'info'`-severity)
   * messages alongside its blocking errors, from a SINGLE parse call — calling `validateField()`
   * and then trying to read warnings off its result separately isn't possible, since
   * `validateField()` only returns `string[] | null`, not the full result. `warnings` is `[]`
   * (never `null`) when there are none, so callers can unconditionally render it.
   */
  validateFieldWithWarnings(field: keyof S, value: unknown, allData: Record<string, unknown>, options?: ParseOptions): { errors: string[] | null; warnings: string[] } {
    const schema = this.scopedFieldSchema(field) ?? this.schema;
    const result = schema.safeParse({ ...allData, [field]: value }, options);
    return this.fieldIssuesSplit(field, result);
  }

  /** Async counterpart of `validateFieldWithWarnings()`. */
  async validateFieldWithWarningsAsync(
    field: keyof S,
    value: unknown,
    allData: Record<string, unknown>,
    options?: ParseOptions
  ): Promise<{ errors: string[] | null; warnings: string[] }> {
    const schema = this.scopedFieldSchema(field) ?? this.schema;
    const result = await schema.safeParseAsync({ ...allData, [field]: value }, options);
    return this.fieldIssuesSplit(field, result);
  }

  /**
   * Use case: converting a `safeParse`/`validateAll` result into the `{ fieldName: string[] }`
   * shape a form UI renders directly under each input. Returns `{}` on success, so callers can
   * unconditionally spread/assign it into error state without an extra success check. Blocking
   * issues only — see `flattenWarnings()` for the non-blocking subset.
   */
  flatten(result: SafeParseResult<any>): Record<string, string[]> {
    if (result.success) return {};
    return result.error.flatten();
  }

  /**
   * Like `flatten()`, but for the `'warning'`/`'info'`-severity subset — works on a SUCCESS
   * result too (unlike `flatten()`, which only has anything to show on failure), since Severity's
   * non-blocking issues ride along on a successful `safeParse()` as well.
   */
  flattenWarnings(result: SafeParseResult<any>): Record<string, string[]> {
    return flattenIssues(result.success ? (result.warnings ?? []) : result.error.warnings);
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
