# Severity — warnings vs. errors

## The problem

Most validators are binary: a check passes or it fails the parse. Real forms often need a third
state — "this is wrong enough to mention, not wrong enough to block submission." Think a password
strength hint, or "this email looks like a typo of a common provider" — worth surfacing, not
worth refusing to save the form over.

`Severity` is modeled on FluentValidation's `.WithSeverity()`: a check can be tagged
`'warning'` or `'info'` instead of the default `'error'`, and a `'warning'`/`'info'`-only failure
never flips a `safeParse()`/`safeParseAsync()` result to `success: false`.

```ts
export type Severity = 'error' | 'warning' | 'info';
```

## Tagging a check

Like RuleSets (see [RuleSets](./rulesets.md)), severity is an option on `.refine()` and
`.superRefine()` — the built-in named validators (`.minLength()`, `.email()`, ...) always run as
blocking errors; there's no `{ severity }` option on them.

```ts
const PasswordSchema = vv.string()
  .minLength(8)                                      // blocking — severity defaults to 'error'
  .refine((pw) => /[A-Z]/.test(pw), 'Consider adding an uppercase letter', { severity: 'warning' });

PasswordSchema.safeParse('longenough');
// { success: true, data: 'longenough', warnings: [{ message: 'Consider adding an uppercase
//   letter', severity: 'warning', code: 'refine', path: [] }] }

PasswordSchema.safeParse('short');
// { success: false, error: ValiValidError } — minLength is still blocking; it never had a
// severity option to begin with
```

`.superRefine()` reports severity per-issue via `ctx.addIssue({ ..., severity: 'warning' })`,
which lets a single `fn` mix blocking and non-blocking issues freely:

```ts
vv.string().superRefine((value, ctx) => {
  if (value.length < 8) {
    ctx.addIssue({ code: 'tooShort', message: 'Must be at least 8 characters' }); // blocking (default)
  }
  if (!/[A-Z]/.test(value)) {
    ctx.addIssue({ code: 'noUppercase', message: 'Consider an uppercase letter', severity: 'warning' });
  }
});
```

## Where warnings show up

**On a successful parse**, warnings ride along on the result instead of being discarded:

```ts
interface SafeParseResultSuccess<T> {
  success: true;
  data: T;
  warnings?: Issue[]; // present only if at least one non-blocking issue fired; omitted otherwise
}
```

**On a failed parse** (at least one OTHER blocking issue exists), the `ValiValidError` carries
every issue, blocking and non-blocking mixed — use `.warnings` to read just the non-blocking
subset:

```ts
class ValiValidError {
  issues: Issue[];               // everything, blocking and non-blocking
  get warnings(): Issue[];       // the 'warning'/'info'-severity subset
  flatten(): Record<string, string[]>;         // blocking issues only
  flattenWarnings(): Record<string, string[]>; // warning/info issues only, same grouping
}
```

## Checking "is this actually invalid?"

Internally, the library has a single choke point — "does this set of issues contain at least one
blocking (`'error'`-severity, or severity-omitted) issue?" — that every `safeParse()`/
`safeParseAsync()` call goes through to decide `success: true` vs. `false`. It isn't part of the
public API surface; if you're collecting `Issue[]` yourself from somewhere other than a
`safeParse()` result, the same check is one line: `issues.some((i) => (i.severity ?? 'error') ===
'error')`.

## Using it in a form: `FormController.validateFieldWithWarnings()`

[`FormController`](./forms-and-frontend-adapters.md) exposes warning-aware helpers so a frontend
adapter doesn't have to re-parse to get both halves:

```ts
import { FormController } from 'vali-valid/form';

const controller = new FormController(SignupSchema);

const { errors, warnings } = controller.validateFieldWithWarnings(
  'password',
  'longenough',
  { email: 'a@b.com', password: 'longenough' },
);
// errors: null — nothing blocking
// warnings: ['Consider adding an uppercase letter']
```

The plain `controller.validateField(...)` only ever returns the blocking subset (`string[] |
null`) — use `validateFieldWithWarnings()` when you also want to render the non-blocking ones.
`FormController.flattenWarnings(result)` mirrors `.flatten()` for a whole-form result, and works
on a SUCCESS result too (unlike `.flatten()`, which only has anything to show on failure).

## Severity on the server adapters

All 6 server adapters (`vali-valid/server/<name>`) surface warnings from a successful validation
on a sibling field — `req.validatedWarnings` for Express/Fastify/Koa/Node, the 4th
argument to the handler for the raw Node adapter — keyed the same way as `errors`
(`{ <source>: { <field>: string[] } }`). The Hapi and NestJS adapters are the two exceptions:
their `pre`/`PipeTransform` return value is injected verbatim as the parsed data with no sibling
slot to also carry warnings — see [server adapters](./server-adapters.md) for the per-adapter
detail.

## Where to go next

- [RuleSets](./rulesets.md) — the other `.refine()`/`.superRefine()`-only option, for scoping
  checks to a wizard step instead of downgrading their blocking-ness.
- [Forms and frontend adapters](./forms-and-frontend-adapters.md) — `FormController` in full.
- [API reference: modifiers](../../api/en/modifiers.md) — `.refine()`/`.superRefine()` exact
  signatures.
