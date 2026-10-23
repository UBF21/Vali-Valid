# API reference — Modifiers

Every schema inherits these from the base `Schema` class — they work the same way regardless of
whether you're calling them on a `StringSchema`, an `ObjectSchema`, or any other schema type.
See [Core concepts](../../guides/en/core-concepts.md) for why most of these return a brand-new
**wrapper** instance (unlike the built-in named checks, which mutate `this` in place).

## `.optional()` / `.nullable()` / `.nullish()`

```ts
schema.optional(): OptionalSchemaType<typeof schema> // undefined passes through, bypassing schema's own checks
schema.nullable(): NullableSchemaType<typeof schema>  // null passes through
schema.nullish(): NullishSchemaType<typeof schema>    // null AND undefined both pass through
```

Each wraps `schema` in a new instance; `schema` itself is unaffected by calling these.

```ts
vv.string().email().optional().safeParse(undefined); // { success: true, data: undefined }
```

## `.default(value)`

```ts
schema.default(value: Output | (() => Output)): DefaultSchemaType<typeof schema>
```

Substitutes `value` (or the result of calling it, if a function — invoked fresh per parse, so a
mutable default like `[]`/`{}` isn't shared across calls) for a missing/`undefined` input,
**before** `schema`'s own checks run — unlike `.catch()`, the substituted default IS validated.

```ts
vv.array(vv.string()).default(() => []).safeParse(undefined); // { success: true, data: [] }
```

## `.catch(fallback)`

```ts
schema.catch(fallback: Output | (() => Output)): CatchSchemaType<typeof schema>
```

If parsing `input` fails for ANY reason, returns `fallback` (or the result of calling it)
instead of an error. Unlike `.default()`, the fallback value is never passed through `schema`'s
own `_parse()`/checks — it's substituted after a failed attempt, not validated. Any
`.refine()`/`.superRefine()`/`.check()` chained AFTER `.catch()` (on the wrapper itself) DOES run
against the final value, fallback included.

```ts
vv.number().int().catch(0).safeParse('not a number'); // { success: true, data: 0 }
```

## `.refine(fn, msg?, options?)`

```ts
schema.refine(
  fn: (value: Output) => boolean | Promise<boolean>,
  msg?: string,
  options?: { severity?: 'error' | 'warning' | 'info'; ruleSet?: string | string[] },
): this
```

Adds a custom check: `fn` returns `true` (valid) or `false` (invalid, reported with `msg` or the
default `refine` message). `fn` may be `async` — detected automatically, which routes the check
through the async path so `.parse()`/`.safeParse()` correctly reject up front with "use
parseAsync()" instead of silently mishandling it.

`options.severity` (default `'error'`) controls whether a failure blocks the parse — see
[Severity](../../guides/en/severity.md). `options.ruleSet` tags the check for
`ParseOptions.ruleSets`-based selective validation — see [RuleSets](../../guides/en/rulesets.md).

```ts
vv.string().refine((pw) => /[A-Z]/.test(pw), 'Needs an uppercase letter', { severity: 'warning' });
```

## `.superRefine(fn, options?)`

```ts
schema.superRefine(
  fn: (value: Output, ctx: ParseContext) => void | Promise<void>,
  options?: { watches?: string[]; ruleSet?: string | string[] },
): this
```

Like `.refine()`, but `fn` reports issues itself via `ctx.addIssue({ code, message?, params?,
path?, severity? })` instead of returning a boolean — so it can add multiple issues, a custom
`path`, or vary the message/severity per failure. `fn` may be `async`, detected the same way as
`.refine()`.

`options.watches` declares which sibling field(s) this check reads via `ctx.parent` — feeds
`FormController.watchersOf()` so a form knows to re-validate this field when a declared
dependency changes (see
[Forms and frontend adapters](../../guides/en/forms-and-frontend-adapters.md)). `options.ruleSet`
is the same RuleSets tag as `.refine()`'s.

```ts
vv.string().superRefine((value, ctx) => {
  if (value.length < 8) ctx.addIssue({ code: 'tooShort', message: 'At least 8 characters' });
  if (!/\d/.test(value)) ctx.addIssue({ code: 'noDigit', message: 'Needs a digit', severity: 'warning' });
}, { watches: ['password'] });
```

## `.check(name, ...args)`

```ts
schema.check(name: string, ...args: unknown[]): this
```

Invokes a validator previously registered via `registerValidator()`/`registerValidatorAsync()`
(see [i18n-and-config](./i18n-and-config.md)), by name. `args` are forwarded to the registered
function AFTER the value itself (`entry.fn(value, ...args)`) — **there is no separate message
parameter**: `.check()` does not accept a custom error message the way `.refine()` does. The
reported message is resolved through the normal i18n lookup, keyed by `name` — register a
message for that key via `addLocale()`/`extendLocale()` if you want something other than the key
itself echoed back.

```ts
registerValidator('employeeId', { fn: (value) => typeof value === 'string' && /^ACME-\d{5}$/.test(value) });
vv.addLocale('en', { employeeId: 'Must be a valid employee ID.' }); // optional — without this,
                                                                      // a failure's message is
                                                                      // literally "employeeId"
vv.string().check('employeeId');
```

Throws synchronously (a plain `Error`, not a `ValiValidError`) if `name` was never registered —
this is a programmer-misuse guard, not a validation failure.

## `.transform(fn)`

```ts
schema.transform<U>(fn: (value: Output, ctx: ParseContext) => U | typeof ABORT): TransformSchemaType<typeof schema, U>
```

Wraps `schema` so a successful parse is piped through `fn`, producing a new output type `U`.
Runs AFTER `schema`'s own checks have passed (contrast with `.preprocess()`, which runs before
any check). `fn` may return an internal `ABORT` sentinel to signal failure without a value — as
of this version that sentinel is not exported from any public subpath, so from outside the
library the practical way to fail a `.transform()` is for `fn` to call `ctx.addIssue({...})`
itself and return any placeholder value; the added issue still fails the parse regardless of
what `fn` returns.

```ts
const CSV = vv.string().transform((s) => s.split(','));
CSV.safeParse('a,b,c'); // { success: true, data: ['a', 'b', 'c'] }
```

## `.pipe(target)`

```ts
schema.pipe<U>(target: Schema<U, any>): PipeSchemaType<typeof schema, typeof target>
```

Parses with `schema` first, then feeds the resulting value into `target.parse()`. Useful for
coercion pipelines:

```ts
vv.string().pipe(vv.coerce.number().int()); // parses a string, then coerces+validates as an int
```

## `.brand<B>()` / `.readonly()`

```ts
schema.brand<B extends string>(): Schema<Brand<Output, B>, Input>
schema.readonly(): Schema<Readonly<Output>, Input>
```

Both are **type-only** — they return `this` with a widened TypeScript type and add no runtime
check at all. `.brand()` tags the output type with a nominal marker so two structurally-identical
schemas' outputs aren't interchangeable in TS; `.readonly()` marks the output `Readonly<...>` for
consumers.

## `.describe(text)` / `.meta(data)`

```ts
schema.describe(text: string): this                       // sets _metaInfo.description
schema.meta(data: Record<string, unknown>): this           // shallow-merges into _metaInfo.data
```

Attach introspection metadata — read back via `FormController.fieldMeta()` (see
[form-controller](./form-controller.md)) or your own tooling. No runtime validation effect.

## Where to go next

- [Severity](../../guides/en/severity.md) and [RuleSets](../../guides/en/rulesets.md) — the two
  options object fields shared by `.refine()`/`.superRefine()`.
- [Composition](./composition.md) — `.when()`/`.switchOn()`, also base-class chain methods.
- [i18n-and-config](./i18n-and-config.md) — `registerValidator()`/`registerValidatorAsync()` in
  full.
