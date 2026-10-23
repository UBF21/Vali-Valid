# API reference — FormController

```ts
import { FormController, createStaleGuard } from 'vali-valid/form';
```

## Constructor

```ts
new FormController<S extends Shape>(schema: ObjectSchema<S>)
```

Builds a dependency map from `schema`'s fields (`.when()`'s watched sibling(s), plus any
`.superRefine(fn, { watches })`) up front, at construction time.

## `watchersOf(field)`

```ts
watchersOf(field: string): string[]
```

Returns the names of every field whose schema is wrapped in `.when()` (or declares
`{ watches: [field] }` on a `.superRefine()`) depending on `field`. Call this after a field's
value changes to know which sibling fields to re-validate.

```ts
controller.watchersOf('password'); // ['confirmPassword']
```

## `fieldMeta(field)`

```ts
fieldMeta(field: keyof S): Record<string, unknown> | undefined
```

Returns whatever was passed to that field's `.meta({...})` call, or `undefined` if it never
called `.meta()`. Does not read `.describe()`'s separate `description` string — call
`.meta({ description: '...' })` if you want that exposed here too.

## `validateField(field, value, allData, options?)`

```ts
validateField(field: keyof S, value: unknown, allData: Record<string, unknown>, options?: ParseOptions): string[] | null
```

Validates a single field's new `value` against the full `allData` snapshot (needed because
`.when()`-dependent fields require sibling values), returning just that field's blocking error
messages — `null` if valid. Scoped internally to just this field's own checks (via
`schema.pick([field])`) when the root schema has no object-level cross-field `.refine()`/
`.superRefine()`, so one slow async check elsewhere in the form doesn't make this call wait on
it; falls back to a full-object parse when the root does have its own object-level check.

Never includes a `'warning'`/`'info'`-severity issue — use `validateFieldWithWarnings()` for
both.

## `validateFieldAsync(field, value, allData, options?)`

```ts
async validateFieldAsync(field: keyof S, value: unknown, allData: Record<string, unknown>, options?: ParseOptions): Promise<string[] | null>
```

Async counterpart of `validateField()`, for schemas with async rules.

## `validateFieldWithWarnings(field, value, allData, options?)`

```ts
validateFieldWithWarnings(field: keyof S, value: unknown, allData: Record<string, unknown>, options?: ParseOptions): { errors: string[] | null; warnings: string[] }
```

Like `validateField()`, but returns both the blocking errors AND the non-blocking (`'warning'`/
`'info'`-severity) messages for this field, from a single parse call. `warnings` is always `[]`
(never `null`) when there are none, so you can render it unconditionally.

## `validateFieldWithWarningsAsync(field, value, allData, options?)`

```ts
async validateFieldWithWarningsAsync(field: keyof S, value: unknown, allData: Record<string, unknown>, options?: ParseOptions): Promise<{ errors: string[] | null; warnings: string[] }>
```

Async counterpart.

## `validateArrayItem(field, value, options?)`

```ts
validateArrayItem(field: keyof S, value: unknown, options?: ParseOptions): string[] | null
```

Validates a single array element against its item schema in isolation (e.g. live feedback on an
"add tag" input before it's pushed into the array), without re-running the whole array's own
checks (`.arrayMinLength()`/`.arrayUnique()`/etc., which only make sense once the item is
actually committed). Throws a plain `Error` if `field` isn't a `vv.array()` field.

## `validateArrayItemAsync(field, value, options?)`

```ts
async validateArrayItemAsync(field: keyof S, value: unknown, options?: ParseOptions): Promise<string[] | null>
```

Async counterpart, for an item schema with async rules.

## `validateArrayItemWithWarnings(field, value, options?)` / `validateArrayItemWithWarningsAsync(...)`

```ts
validateArrayItemWithWarnings(field: keyof S, value: unknown, options?: ParseOptions): { errors: string[] | null; warnings: string[] }
async validateArrayItemWithWarningsAsync(field: keyof S, value: unknown, options?: ParseOptions): Promise<{ errors: string[] | null; warnings: string[] }>
```

Like `validateArrayItem()`/`.validateArrayItemAsync()`, but also returns the item's non-blocking
messages, from a single parse call.

## `validateAll(data, options?)`

```ts
validateAll(data: Record<string, unknown>, options?: ParseOptions): SafeParseResult<any>
```

Validates the whole form at once — intended for submit-time validation. A thin passthrough to
`schema.safeParse()`; pass the result to `.flatten()` to get per-field error arrays.

## `validateAllAsync(data, options?)`

```ts
async validateAllAsync(data: Record<string, unknown>, options?: ParseOptions): Promise<SafeParseResult<any>>
```

Async counterpart, for schemas with async rules.

## `flatten(result)`

```ts
flatten(result: SafeParseResult<any>): Record<string, string[]>
```

Converts a `safeParse()`/`validateAll()` result into the `{ fieldName: string[] }` shape a form
UI renders directly under each input. Returns `{}` on success, so callers can unconditionally
spread it into error state. Blocking issues only.

## `flattenWarnings(result)`

```ts
flattenWarnings(result: SafeParseResult<any>): Record<string, string[]>
```

Like `flatten()`, but for the `'warning'`/`'info'`-severity subset — works on a SUCCESS result
too (unlike `flatten()`, which only has anything to show on failure), since Severity's
non-blocking issues ride along on a successful `safeParse()` as well.

## `createStaleGuard<T>()`

```ts
function createStaleGuard<T>(): (promise: Promise<T>) => Promise<T | undefined>
```

Guards against the classic async-field-validation race: two keystrokes fire two
`validateFieldAsync()` calls, and the first (slower) resolves AFTER the second (faster) one.
Wrapping each call in a per-field guard discards a resolved value from a call that's since been
superseded by a newer one — never suppresses a rejection, only a stale resolved value.

```ts
const guard = createStaleGuard<string[] | null>();
const result = await guard(controller.validateFieldAsync('email', value, allData));
if (result === undefined) return; // a newer call already superseded this one
setEmailErrors(result);
```

Create one guard per field (or per anything that can race with itself) — `FormController` itself
is stateless, so this is the one piece every framework adapter needs to avoid applying an
out-of-order result.

## Where to go next

- [Severity](../../guides/en/severity.md) — the warning-aware methods above, in context.
- [Forms and frontend adapters](../../guides/en/forms-and-frontend-adapters.md) — why a shared
  controller instead of 4 separate implementations.
