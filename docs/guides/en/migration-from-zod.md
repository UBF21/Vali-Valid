# Coming from Zod

This guide is for developers who already know Zod and want the quickest path to reading/writing
vali-valid schemas. It is not the v3→v4 migration guide for existing vali-valid users — see
[`MIGRATION.md`](../../../MIGRATION.md) for that.

## The shape of things

| Zod | vali-valid |
|---|---|
| `z.object({...})` | `vv.object({...})` |
| `z.infer<typeof schema>` | `vv.infer<typeof schema>` |
| `schema.parse(x)` | `schema.parse(x)` — same |
| `schema.safeParse(x)` | `schema.safeParse(x)` — same shape: `{ success, data }` / `{ success, error }` |
| `z.ZodError` | `ValiValidError` |
| `error.flatten()` | `error.flatten()` — simpler: `Record<string, string[]>` directly, no `fieldErrors`/`formErrors` split |
| `error.format()` | `error.format()` — same idea: a tree with `_errors` per node |

The top-level API is deliberately familiar — if you know Zod's `parse`/`safeParse` mental model,
most of what changes is method names on individual schema types, plus a few vali-valid-only
capabilities (severity, rule sets, timezone-aware dates) that have no Zod equivalent at all.

## Thin aliases, for the switching cost

A handful of one-line aliases exist purely so Zod muscle memory doesn't break on day one — they
delegate to vali-valid's own canonical method, no separate logic:

| Zod | vali-valid alias (delegates) | vali-valid canonical name |
|---|---|---|
| `z.string().min(n)` | `string().min(n)` | `string().minLength(n)` |
| `z.string().max(n)` | `string().max(n)` | `string().maxLength(n)` |
| `z.string().length(n)` | `string().length(n)` | `string().exactLength(n)` |
| `z.array(x).min(n)` | `array(x).min(n)` | `array(x).arrayMinLength(n)` |
| `z.array(x).max(n)` | `array(x).max(n)` | `array(x).arrayMaxLength(n)` |
| `z.array(x).length(n)` | `array(x).length(n)` | `array(x).arrayExactLength(n)` |
| `z.number().min(n)` | `number().min(n)` | `number().greaterThanOrEqual(n)` (inclusive, matches `z.number().min()` exactly) |
| `z.number().max(n)` | `number().max(n)` | `number().lessThanOrEqual(n)` |

The canonical names are what show up in error codes, i18n message keys, and the rest of this
documentation — learn those once you're past the first week.

## Primitives

```ts
// Zod
z.string(); z.number(); z.boolean(); z.date(); z.bigint();
z.literal('x'); z.enum(['a', 'b']); z.nativeEnum(MyEnum);

// vali-valid
vv.string(); vv.number(); vv.boolean(); vv.date(); vv.bigint();
vv.literal('x'); vv.enum(['a', 'b'] as const); vv.nativeEnum(MyEnum);
```

## Objects and composition

```ts
// Zod
const User = z.object({ id: z.number(), role: z.enum(['admin', 'user']) });
User.pick({ id: true });
User.omit({ role: true });
User.extend({ email: z.string() });
User.merge(Other);
User.partial();

// vali-valid — same ideas, array-of-keys instead of a boolean map for pick/omit
const User = vv.object({ id: vv.number(), role: vv.enum(['admin', 'user'] as const) });
User.pick(['id']);
User.omit(['role']);
User.extend({ email: vv.string() });
User.merge(Other);
User.partial();
```

`.strict()` / `.passthrough()` / `.catchall(schema)` work the same as Zod's for unknown-key
handling.

## Unions and discriminated unions

```ts
// Zod
z.union([A, B]);
z.discriminatedUnion('type', [Click, Keypress]);

// vali-valid
vv.union([A, B]);                               // or: A.or(B)
vv.discriminatedUnion('type', { click: Click, keypress: Keypress }); // keyed object, not an array
```

vali-valid's `discriminatedUnion()` also accepts an array of object schemas (vali-valid infers
the discriminant key's literal value from each), if you'd rather not write the keyed form.

## Refinements

```ts
// Zod
schema.refine((v) => v.length > 0, 'Required');
schema.superRefine((v, ctx) => { if (bad) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Bad' }); });

// vali-valid — same two-tier design
schema.refine((v) => v.length > 0, 'Required');
schema.superRefine((v, ctx) => { if (bad) ctx.addIssue({ code: 'custom', message: 'Bad' }); });
```

vali-valid's `.refine()`/`.superRefine()` also accept an `async` function directly — detected
automatically, no separate async variant to remember. And both take an options object Zod's
versions don't have: `{ severity: 'warning' | 'info' }` (see [Severity](./severity.md)) and
`{ ruleSet: 'step1' }` (see [RuleSets](./rulesets.md)).

## Conditional/branching schemas

Zod has no first-class sibling-conditional primitive — you reach for `.superRefine()` with a
manual `ctx.addIssue()`, or a discriminated union if the branches are structurally different.
vali-valid has a dedicated primitive for "this field's own schema changes based on a sibling's
value":

```ts
vv.object({
  role: vv.enum(['admin', 'user'] as const),
  phone: vv.string().optional().when('role', { is: 'admin', then: vv.string().required() }),
});
```

See [API reference: composition](../../api/en/composition.md#when) for `.when()` and
`.switchOn()`.

## Transforms, defaults, catch

```ts
// Zod
z.string().transform((s) => s.length);
z.string().default('x');
z.string().catch('fallback');
z.string().pipe(z.number());

// vali-valid — same method names, same semantics
vv.string().transform((s) => s.length);
vv.string().default('x');
vv.string().catch('fallback');
vv.string().pipe(vv.number());
```

## What has no Zod equivalent at all

These are vali-valid-only — there's nothing to "translate" from Zod because Zod doesn't ship the
concept:

- **Severity** (`{ severity: 'warning' | 'info' }` on `.refine()`/checks) — see
  [Severity](./severity.md).
- **RuleSets** (`{ ruleSet: '...' }` + `ParseOptions.ruleSets`) — see [RuleSets](./rulesets.md).
- **Calendar-aware date checks with timezone** (`minAge`, `isWeekday`, `withinNext`, ...) — see
  [Dates and timezones](./dates-and-timezones.md).
- **`toProblemDetails()`** (RFC 7807 error envelopes) across 6 first-party server adapters — see
  [Problem Details](./problem-details.md).
- **`DisplayNameResolver`** for cross-field i18n messages — see [i18n](./i18n.md).
- **`FormController`**, a framework-agnostic form engine with first-party React/Vue/Svelte/
  Angular packages built on it — see
  [Forms and frontend adapters](./forms-and-frontend-adapters.md).

## Where to go next

- [Core concepts](./core-concepts.md) — the one behavioral difference to watch for: chaining
  mutates, it doesn't clone.
- [API reference](../../api/en/) — every method, grouped by area.
