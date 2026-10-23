# API reference — Composition

Covers `vv.union()`/`.or()`, `vv.discriminatedUnion()`, `vv.intersection()`/`.and()`,
`vv.lazy()`, `vv.preprocess()`, `vv.coerce`, `.when()`, and `.switchOn()`.

## Union

```ts
vv.union<Members extends readonly AnySchema[]>(members: Members): UnionSchema<Members>
schema.or<S extends AnySchema>(other: S): UnionSchema<[this, S]>
```

Valid if the input matches ANY member. `.or()` is sugar for a 2-member union built from the
schema you call it on:

```ts
const StringOrNumber = vv.union([vv.string(), vv.number()]);
const same = vv.string().or(vv.number());
```

A failing union reports an `invalid_union` issue whose `unionErrors: Issue[][]` carries one
issue list per member that was tried, in order — useful for showing "here's why none of the
options matched."

## Discriminated union

```ts
vv.discriminatedUnion<D extends string, V extends Record<string, ObjectSchema<any>>>(
  discriminatorKey: D,
  variants: V,
): DiscriminatedUnionSchema<D, V>

// also accepts an array form:
vv.discriminatedUnion<D extends string>(
  discriminatorKey: D,
  variants: ObjectSchema<any>[],
): DiscriminatedUnionSchema<D, Record<string, ObjectSchema<any>>>
```

Faster and more precise than a plain `union()` when every member is an object distinguished by
one literal field — only the matching variant's schema actually runs, instead of trying every
member in turn:

```ts
const Click = vv.object({ type: vv.literal('click'), x: vv.number(), y: vv.number() });
const Keypress = vv.object({ type: vv.literal('keypress'), key: vv.string() });

const Event = vv.discriminatedUnion('type', { click: Click, keypress: Keypress });
// or: vv.discriminatedUnion('type', [Click, Keypress]) — the discriminant's literal value is
// read directly off each object schema's own `type` field
```

## Intersection

```ts
vv.intersection<A extends AnySchema, B extends AnySchema>(a: A, b: B): IntersectionSchema<A, B>
schema.and<S extends AnySchema>(other: S): IntersectionSchema<this, S>
```

Valid only if the input satisfies BOTH schemas. For two object schemas, the output is the merge
of both parsed shapes:

```ts
const HasId = vv.object({ id: vv.number() });
const HasName = vv.object({ name: vv.string() });
const Both = vv.intersection(HasId, HasName); // { id: number; name: string }
```

## Lazy (recursive schemas)

```ts
vv.lazy<S extends AnySchema>(getter: () => S): LazySchema<S>
```

Defers resolving the inner schema until parse time, which is what makes a genuinely
self-referential schema possible without a circular reference at module-evaluation time:

```ts
interface TreeNode { value: number; children: TreeNode[]; }

const Tree: Schema<TreeNode> = vv.lazy(() =>
  vv.object({ value: vv.number(), children: vv.array(Tree) }),
);
```

Recursion depth is capped (`MAX_PARSE_DEPTH = 1000`) — a genuinely unbounded recursive input
fails cleanly with a `max_depth_exceeded` issue instead of a raw stack-overflow crash. Note that
`.lazy()` has no `$ref`/`$defs` support in [`toJSONSchema()`/`toOpenAPI()`](#json-schema--openapi) —
exporting a self-referential `lazy()` schema throws a clear error rather than looping forever.

## Preprocess

```ts
vv.preprocess<O>(fn: (input: unknown) => unknown, inner: Schema<O, any>): PreprocessSchema<O>
```

Runs `fn` over the raw input BEFORE it reaches `inner`'s own type check — `inner` only ever sees
`fn`'s output, even for input that would otherwise fail `inner`'s check outright:

```ts
const TrimmedNumber = vv.preprocess((input) => (typeof input === 'string' ? input.trim() : input), vv.string());
```

Unlike `.transform()` (which runs AFTER a schema's checks have already passed), `.preprocess()`
always runs, before any check. `fn` may be `async`, detected automatically.

## Coerce

```ts
vv.coerce.number(): NumberSchema  // Number(input); '' and NaN fail with 'coerceNumber'
vv.coerce.string(): StringSchema  // String(input); never fails at the coercion step itself
vv.coerce.date(): DateSchema      // new Date(input); NaN time fails with 'coerceDate'
vv.coerce.boolean(): BooleanSchema // 'true'/'1'/'yes'/'on' -> true; 'false'/'0'/'no'/'off'/'' -> false;
                                    // anything else fails with 'coerceBoolean'
```

Each `vv.coerce.*()` schema extends its real leaf-schema counterpart, so the full chain API
(`.int()`, `.minLength()`, `.minDate()`, ...) is available directly — no `.pipe()` needed:

```ts
vv.coerce.number().int().positive().safeParse('42'); // { success: true, data: 42 }
```

## `.when()` — conditional schema based on a sibling field

```ts
schema.when(fieldOrFields: string | string[], config: {
  is: unknown | ((...values: unknown[]) => boolean) | ((...values: unknown[]) => Promise<boolean>);
  then: typeof schema;
  otherwise?: typeof schema; // defaults to `schema` itself
}): WhenSchema<typeof schema>
```

Conditionally swaps `schema` for `config.then` based on one or more sibling fields, evaluated
against the object being validated. `config.is` is either a value compared with `===` (when
watching a single field) or a predicate called with the watched field value(s) as positional
args — the predicate may be `async`, detected automatically.

```ts
vv.object({
  role: vv.enum(['admin', 'user'] as const),
  phone: vv.string().optional().when('role', { is: 'admin', then: vv.string().required() }),
});
```

This is a **runtime-only** behavior switch — the statically inferred TypeScript output type is
always `schema`'s own type, regardless of which branch actually ran at parse time. Only makes
sense on a field inside an `object()` shape (it reads the sibling via the parse context's
parent).

## `.switchOn()` — fluent N-way switch over a discriminator field

```ts
schema.switchOn(field: string): SwitchOnSchema<typeof schema>
// .case(value: unknown, then: typeof schema): SwitchOnSchema<typeof schema>  — chainable
// .default(fallback: typeof schema): SwitchOnSchema<typeof schema>           — chainable
```

```ts
vv.string()
  .switchOn('plan')
  .case('free', vv.string().maxLength(10))
  .case('pro', vv.string().maxLength(1000))
  .default(vv.string());
```

Each `.case(value, then)` is tried in order — first `===` match wins, no fallthrough.
`.default()` runs when none match (falls back to the base schema itself if `.default()` is never
called). Same runtime-only-behavior caveat as `.when()`.

## JSON Schema / OpenAPI export

```ts
vv.toJSONSchema(schema: AnySchema): object // JSON Schema Draft-07 document
vv.toOpenAPI(schema: AnySchema): object    // OpenAPI 3.0-style Schema Object
```

```ts
const UserSchema = vv.object({ id: vv.number().int().positive(), email: vv.string().email() });

vv.toJSONSchema(UserSchema);
// { $schema: '...', type: 'object', properties: { id: {...}, email: { type: 'string', format: 'email' } }, required: [...] }

vv.toOpenAPI(UserSchema);
// same shape, nullability expressed as `nullable: true` instead of a `type` array
```

Check codes with a direct JSON Schema keyword (`minLength`, `email`, `pattern`, `numberRange`,
`arrayUnique`, ...) map 1:1. Anything without one lands in an `x-vali-valid.checks` extension
instead of a silently-wrong mapping. Types with no JSON representation (`bigint`, `date`, `map`,
`symbol`, `function`, `promise`, `instanceOf`, `file`, `image`) get a best-effort fragment
flagged via `x-vali-valid.representable: false`.

## Where to go next

- [Collections](./collections.md) — object/array/tuple/record/set/map.
- [Modifiers](./modifiers.md) — `.optional()`, `.refine()`, `.transform()`, `.pipe()`, and the
  rest of the base `Schema` chain every schema above inherits.
