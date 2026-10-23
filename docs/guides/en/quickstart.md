# Quickstart

## Install

```bash
npm install vali-valid
```

Requires Node >=14. Works identically under ESM and CJS — `tsup` builds both from the same
source, no config needed on your end.

## Your first schema

A schema describes the shape of valid data and how to validate it. The `vv` namespace holds
every schema factory:

```ts
import { vv } from 'vali-valid';

const UserSchema = vv.object({
  id: vv.number().int().positive(),
  email: vv.string().email(),
  age: vv.number().int().greaterThanOrEqual(0).optional(),
});
```

You can also import factories by name instead of going through `vv`:

```ts
import { object, number, string } from 'vali-valid';

const UserSchema = object({
  id: number().int().positive(),
  email: string().email(),
});
```

Both styles produce the exact same schema — `vv.object` is just `object` attached to a namespace
object, for people who prefer one import over many.

## `parse()` vs `safeParse()`

Every schema exposes four parse entry points: `parse`, `safeParse`, `parseAsync`,
`safeParseAsync`.

**`parse(input)`** returns the typed value directly, or throws a `ValiValidError`:

```ts
try {
  const user = UserSchema.parse({ id: 1, email: 'not-an-email' });
} catch (err) {
  if (err instanceof Error && err.name === 'ValiValidError') {
    console.log((err as any).issues); // array of Issue
  }
}
```

**`safeParse(input)`** never throws. It returns a discriminated union you check with `.success`:

```ts
const result = UserSchema.safeParse({ id: 1, email: 'not-an-email' });

if (result.success) {
  console.log(result.data); // typed as { id: number; email: string; age?: number }
} else {
  console.log(result.error.flatten());
  // { email: ['Does not have email format.'] }
}
```

`safeParse` is almost always the right default for user-facing validation — you check `.success`
once and branch, instead of wrapping every call in `try`/`catch`. Reach for `parse()` in contexts
where invalid input really is an exceptional, unrecoverable condition (startup config, an internal
invariant you expect to always hold).

If a schema has any async rule (an async `.refine()`, `.superRefine()`, or a registered async
`.check()`), calling `parse()`/`safeParse()` on it throws immediately with a message telling you
to use the `*Async` variant instead — vali-valid never silently skips an async check or returns a
`Promise` where you expect a plain value.

```ts
const schema = vv.string().refine(async (v) => !(await isTaken(v)), 'Already taken');

schema.safeParse('x');       // throws: "use safeParseAsync() instead"
await schema.safeParseAsync('x'); // works
```

## Type inference with `vv.infer<>`

You rarely need to hand-write a type alongside a schema — `vv.infer<typeof schema>` derives it:

```ts
const UserSchema = vv.object({
  id: vv.number().int(),
  email: vv.string().email(),
  age: vv.number().optional(),
});

type User = vv.infer<typeof UserSchema>;
// type User = { id: number; email: string; age?: number }
```

`vv.infer<S>` is the *output* type — after any `.transform()`/`.default()`/`.catch()` has run.
If a schema's input and output types differ (e.g. a `.transform()` that parses a string into a
`Date`), `vv.input<S>` gives you the pre-transform input type instead:

```ts
const IsoDate = vv.string().transform((s) => new Date(s));
type In = vv.input<typeof IsoDate>;   // string
type Out = vv.infer<typeof IsoDate>;  // Date (same as vv.output<typeof IsoDate>)
```

## Where to go next

- [Core concepts](./core-concepts.md) — immutability, `Issue`/`ValiValidError`, `criteriaMode`.
- [Coming from Zod](./migration-from-zod.md) — if you already know Zod's API.
- [API reference](../../api/en/) — every schema method, with signatures.
