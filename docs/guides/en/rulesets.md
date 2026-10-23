# RuleSets — selective validation per step

## The problem

A multi-step signup wizard, or a "create" endpoint that doubles as a "partial update" endpoint,
often needs a *different subset of a single field's own checks* active depending on context —
not a different field list (that's what `.pick()`/`.omit()`/`.partial()` are for), but a
different subset of the rules on the SAME field.

Without RuleSets, the usual workaround is maintaining two (or more) near-duplicate schemas, one
per step, and keeping them in sync by hand. `ParseOptions.ruleSets` avoids that: tag each check
with the step(s) it belongs to, write the schema once, and pass which tags are active per call.

## Tagging a check

RuleSet tagging is an option on `.refine()` and `.superRefine()` — the two general-purpose check
methods every schema inherits from the base `Schema` class:

```ts
vv.string().refine((pw) => pw.length >= 8, 'Too short', { ruleSet: 'step1' });
vv.string().superRefine((pw, ctx) => {
  if (!/\d/.test(pw)) ctx.addIssue({ code: 'needsDigit', message: 'Needs a digit' });
}, { ruleSet: 'step2' });
```

> **Built-in named validators are not taggable.** Methods like `.minLength()`, `.email()`,
> `.minAge()`, etc. do not take a `ruleSet` option — they always run on every parse call. Only
> `.refine()`/`.superRefine()` checks can be scoped to a RuleSet. If you need a built-in rule
> (e.g. "at least 8 characters") to be step-scoped, re-express it as a `.refine()`:
> `.refine((v) => v.length >= 8, 'Too short', { ruleSet: 'step1' })`.

`ruleSet` accepts a single tag or an array of tags (`{ ruleSet: ['step1', 'draft'] }`) — the
check runs if ANY of its tags is active for a given parse call.

**A check with no `ruleSet` tag always runs**, regardless of `ParseOptions.ruleSets` — tagging is
opt-in. This means adding RuleSets to one field of an existing schema never changes the behavior
of every other, untagged field or check.

## Activating a subset at parse time

```ts
schema.safeParse(data, { ruleSets: ['step1'] });   // only step1-tagged refine/superRefine checks
                                                     // (+ every untagged check) run
schema.safeParse(data);                             // omitted — every check runs, tagged or not
```

## Worked example: a 3-step signup wizard

```ts
import { vv } from 'vali-valid';

const SignupSchema = vv.object({
  // untagged built-in check — always validated, every step
  email: vv.string().email(),

  password: vv.string()
    .refine((pw) => pw.length >= 8, 'At least 8 characters', { ruleSet: 'step1' })
    .refine((pw) => /[A-Z]/.test(pw), 'Needs an uppercase letter', { ruleSet: 'step1' }),

  displayName: vv.string()
    .refine((v) => v.length >= 2, 'Too short', { ruleSet: 'step2' })
    .refine((v) => v.length <= 30, 'Too long', { ruleSet: 'step2' }),

  acceptedTerms: vv.boolean()
    .refine((v) => v === true, 'You must accept the terms', { ruleSet: 'step3' }),
});

// Step 1: email's untagged check + password's step1-tagged checks are enforced —
// displayName/acceptedTerms checks are SKIPPED (not "treated as valid" — their check functions
// just never run, so an invalid or missing value for them doesn't fail this particular call).
SignupSchema.safeParse(draftState, { ruleSets: ['step1'] });

// Step 2: email + displayName checks are enforced.
SignupSchema.safeParse(draftState, { ruleSets: ['step2'] });

// Final submit: no ruleSets option — every tagged AND untagged check runs.
SignupSchema.safeParse(finalState);
```

A field can belong to more than one step by giving it multiple tags, or by chaining several
`.refine()` calls with different single tags on the same field — each check is evaluated
independently against the active set.

## RuleSets vs. `.pick()`/`.omit()`/`.partial()`

RuleSets narrow which **checks** run on fields that are still present in the result. They are
not a replacement for narrowing which **fields** exist in the schema at all:

- Need to validate only a subset of an object's *fields* (e.g. a PATCH endpoint that only
  received 2 of 5 properties)? Use `.pick()`/`.omit()`/`.partial()`.
- Need to validate a different subset of *rules on the same field* depending on context (e.g. a
  wizard step, or a draft-vs-final distinction)? Use RuleSets.

The two compose freely — a `.partial()` schema's remaining fields can still have RuleSet-tagged
`.refine()` checks of their own.

## Where to go next

- [Severity](./severity.md) — a different axis of "how strict should this check be right now,"
  for warnings instead of step-scoping. Also `.refine()`/`.superRefine()`-only.
- [API reference: modifiers](../../api/en/modifiers.md) — `.refine()`/`.superRefine()` full
  signatures.
