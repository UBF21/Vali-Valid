# API reference — Collections

Covers `vv.object()`, `vv.array()`, `vv.tuple()`, `vv.record()`, `vv.set()`, `vv.map()`.

## Object

```ts
vv.object<S extends Shape>(shape: S): ObjectSchema<S>
// Shape = Record<string, Schema<unknown, any>>
```

By default (`'strip'` mode), keys not present in `shape` are silently dropped from the output.

| Method | Signature | Description |
|---|---|---|
| `.strict()` | `(): this` | Rejects input with any key not in `shape` (an `unrecognizedKeys` issue), instead of stripping it. |
| `.passthrough()` | `(): this` | Keeps unknown keys in the output as-is, unvalidated (`__proto__`/`constructor`/`prototype` are always dropped for safety regardless of mode). |
| `.catchall(schema)` | `(schema: AnySchema): this` | Validates every unknown key's value against `schema` instead of stripping/passing it through. |
| `.pick(keys)` | `<K extends keyof S>(keys: K[]): ObjectSchema<Pick<S, K>>` | New schema keeping only `keys` — other fields are entirely absent, not just unvalidated. |
| `.omit(keys)` | `<K extends keyof S>(keys: K[]): ObjectSchema<Omit<S, K>>` | New schema with `keys` removed — the inverse of `.pick()`. |
| `.extend(extension)` | `<E extends Shape>(extension: E): ObjectSchema<S & E>` | New schema with `extension`'s fields added; on collision, `extension` wins. |
| `.merge(other)` | `<O extends Shape>(other: ObjectSchema<O>): ObjectSchema<S & O>` | New schema unioning both shapes; on collision, `other` wins. |
| `.partial()` | `(): ObjectSchema<{ [K in keyof S]: Optional<S[K]> }>` | New schema with every top-level field wrapped in `.optional()`. Does not recurse into nested objects. |
| `.deepPartial()` | `(): ObjectSchema<any>` | Like `.partial()`, but recurses into any field that is itself an `ObjectSchema`. Array/union/etc. fields containing objects are not recursed into — only direct `ObjectSchema` fields. |
| `.dateAfterField(field, refField, msg?)` | `<K, R extends keyof S>(field: K, refField: R, msg?: string): this` | Fails unless `data[field]` is a `Date` strictly after `data[refField]`. Silently skipped (not a false failure) if either field isn't actually a `Date` at parse time (e.g. it was `optional()` and omitted). |
| `.dateBeforeField(field, refField, msg?)` | same shape | Like `.dateAfterField()`, reversed predicate. |

`.pick()`/`.omit()`/`.extend()`/`.merge()`/`.partial()`/`.deepPartial()` all preserve the
original schema's own checks (`.refine()`/`.superRefine()`), unknown-keys mode, and
`.catchall()` schema onto the new instance — none of them silently reset to defaults.

```ts
const Address = vv.object({ city: vv.string(), zip: vv.string() });
const User = vv.object({ id: vv.number(), address: Address }).strict();

const PublicUser = User.pick(['id']);
const UserWithEmail = User.extend({ email: vv.string().email() });
```

## Array

```ts
vv.array<T extends AnySchema>(item: T): ArraySchema<T>
// equivalently: someSchema.array()
```

| Method | Signature | Description |
|---|---|---|
| `.arrayMinLength(n, msg?)` | `(n: number, msg?: string): this` | Fails if `length < n` (inclusive). |
| `.arrayMaxLength(n, msg?)` | `(n: number, msg?: string): this` | Fails if `length > n` (inclusive). |
| `.arrayExactLength(n, msg?)` | `(n: number, msg?: string): this` | Fails unless `length === n`. |
| `.arrayUnique(msg?)` | `(msg?: string): this` | Fails if any two elements produce the same `JSON.stringify(...)` key (not a true deep-equal). |
| `.arrayContains(needle, msg?)` | `(needle: unknown, msg?: string): this` | Fails unless `array.includes(needle)` (SameValueZero — reference equality for objects). |
| `.min(n, msg?)` | *alias* | Delegates to `.arrayMinLength(n, msg)`. |
| `.max(n, msg?)` | *alias* | Delegates to `.arrayMaxLength(n, msg)`. |
| `.length(n, msg?)` | *alias* | Delegates to `.arrayExactLength(n, msg)`. |

```ts
vv.array(vv.string()).arrayMinLength(1).arrayUnique();
```

Items are validated in order; under `.parseAsync()`/`.safeParseAsync()`, async item checks run
sequentially (not in parallel) so error paths stay correct at any nesting depth.

## Tuple

```ts
vv.tuple<Items extends readonly AnySchema[]>(items: Items, rest?: AnySchema): TupleSchema<Items>
```

A fixed-length array where each position has its own schema. Pass `rest` to allow extra trailing
elements, validated against `rest` instead of causing a length mismatch:

```ts
const Point = vv.tuple([vv.number(), vv.number()]); // exactly [x, y]
const Row = vv.tuple([vv.string()], vv.number());    // [string, ...number[]]
```

## Record

```ts
vv.record<K extends Schema<string, any>, V extends AnySchema>(keySchema: K, valueSchema: V): RecordSchema<K, V>
```

Validates a plain object whose keys all match `keySchema` and whose values all match
`valueSchema` — output type `Record<string, V['_output']>`:

```ts
vv.record(vv.string(), vv.number()); // { [key: string]: number }
```

## Set

```ts
vv.set<T extends AnySchema>(item: T): SetSchema<T>
```

Validates a real `Set` instance, checking every element against `item` — output type
`Set<T['_output']>`.

## Map

```ts
vv.map<K extends AnySchema, V extends AnySchema>(keySchema: K, valueSchema: V): MapSchema<K, V>
```

Validates a real `Map` instance, checking every key/value pair — output type
`Map<K['_output'], V['_output']>`.

## Where to go next

- [Composition](./composition.md) — union/discriminatedUnion/intersection/lazy/`.when()`/
  `.switchOn()`.
- [Modifiers](./modifiers.md) — `.optional()`, `.refine()`, and the rest of the base `Schema`
  chain.
