# Core concepts

## Chaining mutates the builder, not a copy — know this before you branch

Unlike some schema libraries, calling a check method (`.minLength()`, `.email()`, `.int()`, ...)
**mutates the same schema instance** and returns `this` — it does not clone a new schema under
the hood. For a straight-line chain this is invisible:

```ts
const schema = vv.string().minLength(3).email();
// one StringSchema instance, with two checks pushed onto it
```

The gotcha shows up if you hold onto an intermediate step and branch from it:

```ts
const base = vv.string().minLength(3);
const a = base.email();        // mutates `base` in place, adds the email check
const b = base.url();          // ALSO mutates the same instance — `a`, `b`, and `base` are the
                                // same object, now with minLength + email + url all applied
```

If you need two independent variants of a schema, start from a fresh factory call for each
branch, or isolate variants behind a function that builds a new schema every time:

```ts
const makeBase = () => vv.string().minLength(3);
const a = makeBase().email();
const b = makeBase().url();
```

**Wrapper modifiers are the exception** — `.optional()`, `.nullable()`, `.nullish()`,
`.default()`, `.catch()`, `.transform()`, `.pipe()`, `.array()`, `.or()`, `.and()`, `.when()`, and
`.switchOn()` each return a **new** wrapper schema holding a reference to the schema you called
them on, rather than mutating it:

```ts
const email = vv.string().email();
const optionalEmail = email.optional(); // a new OptionalSchema wrapping `email`
email.minLength(5); // still mutates the SAME `email` instance that optionalEmail wraps —
                     // optionalEmail now also requires minLength(5), since it holds a reference,
                     // not a snapshot
```

The practical rule: finish adding checks to a schema (or build it in one expression) before you
wrap or branch from it.

## `parse()` throws, `safeParse()` never does

```ts
schema.parse(input);       // returns Output, or throws ValiValidError
schema.safeParse(input);   // returns { success: true, data } | { success: false, error }
```

Both have async counterparts (`parseAsync`/`safeParseAsync`) required for any schema with an
async rule. See [Quickstart](./quickstart.md#parse-vs-safeparse) for the full comparison.

## `Issue` and `ValiValidError`

Every validation failure is represented as an `Issue`:

```ts
interface Issue {
  path: (string | number)[]; // e.g. ['address', 'zip'] or ['tags', 0]
  code: string;               // e.g. 'too_small', 'invalid_type', 'email'
  message: string;            // resolved, locale-aware display string
  params?: Record<string, unknown>;
  unionErrors?: Issue[][];    // populated only for 'invalid_union' issues
  severity?: 'error' | 'warning' | 'info'; // omitted means 'error'
}
```

`parse()`/`parseAsync()` throw a `ValiValidError` (a real `Error` subclass, `.name ===
'ValiValidError'`) carrying every collected `issues`. `safeParse()`/`safeParseAsync()` carry the
same error as `.error` on a `{ success: false }` result instead of throwing it.

`ValiValidError` has three shaping helpers:

- **`.flatten()`** → `Record<string, string[]>`, keyed by serialized path (`'address.zip'`,
  `'tags[0]'`) — the shape most form UIs render directly.
- **`.flattenWarnings()`** → same shape, but for the `'warning'`/`'info'`-severity subset only
  (see [Severity](./severity.md)).
- **`.format()`** → a nested tree mirroring the schema's own shape, with each node's own issues
  under a `_errors` key — useful when you need to walk nested object/array structure rather than
  a flat map.

```ts
const result = UserSchema.safeParse(badInput);
if (!result.success) {
  result.error.flatten();        // { email: ['Does not have email format.'] }
  result.error.format();         // { email: { _errors: ['Does not have email format.'] } }
}
```

## `criteriaMode`: collect every error, or stop at the first

By default every field's failing checks are collected in one pass — a deliberate difference from
Zod/Yup's fail-fast default:

```ts
schema.safeParse(data, { criteriaMode: 'all' });        // default — every error, every field
schema.safeParse(data, { criteriaMode: 'firstError' });  // stop at the first failing check per field
```

`criteriaMode` is one of several options on `ParseOptions`, the second argument to
`safeParse()`/`safeParseAsync()` (and, via a schema's own API, `parse()`/`parseAsync()` take no
options — they always run in full). The others are `locale` (see [i18n](./i18n.md)) and
`ruleSets` (see [RuleSets](./rulesets.md)).

## Where to go next

- [Severity](./severity.md) — non-blocking warnings riding alongside a successful parse.
- [RuleSets](./rulesets.md) — selectively running a subset of a field's checks.
- [API reference: modifiers](../../api/en/modifiers.md) — every wrapper modifier's exact
  signature.
