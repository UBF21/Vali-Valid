# Forms and frontend adapters

## `FormController` — the framework-agnostic form engine

`vali-valid/form`'s `FormController<S>` wraps an `ObjectSchema<S>` with the pieces a
controlled-input form UI needs, but that aren't naturally part of a plain `safeParse()` call:

- **Per-field validation** that still sees sibling values (needed for `.when()`-dependent
  fields), without re-running every OTHER field's (possibly slow, async) checks.
- **Cross-field dependency tracking** — "if field X changes, which other fields' validation
  might now be stale?" — derived automatically from `.when()` and `.superRefine({ watches })`.
- **Array-item validation in isolation** — validate one new array element (e.g. an "add tag"
  input) before it's committed, without re-running the whole array's own `.arrayMinLength()`/
  `.arrayUnique()`/etc.
- **Warning-aware variants** of all of the above, for [Severity](./severity.md).
- **Field metadata lookup** (`.meta({...})`) for building a form's labels/widgets from the schema
  itself, instead of a hand-maintained parallel config.

```ts
import { FormController } from 'vali-valid/form';
import { vv } from 'vali-valid';

const SignupSchema = vv.object({
  password: vv.string().minLength(8),
  confirmPassword: vv.string()
    .superRefine((value, ctx) => {}, { watches: ['password'] })
    .refine((v) => true, 'placeholder'),
});

const controller = new FormController(SignupSchema);

controller.watchersOf('password'); // ['confirmPassword'] — re-validate this when password changes

const errors = controller.validateField('password', 'short', { password: 'short', confirmPassword: '' });
// ['The field must have at least 8 characters.']

const result = controller.validateAll({ password: 'short', confirmPassword: '' });
controller.flatten(result); // { password: ['The field must have at least 8 characters.'] }
```

See [API reference: form-controller](../../api/en/form-controller.md) for every method's exact
signature, and [Severity](./severity.md#using-it-in-a-form-formcontrollervalidatefieldwithwarnings)
for the warning-aware methods.

## Why a shared controller instead of 4 separate implementations

`FormController` has no dependency on React, Vue, Svelte, or Angular — it only needs an
`ObjectSchema`. Each framework has very different idioms for "re-render when a value changes"
(hooks vs. composables vs. stores vs. signals/zone), so re-deriving dependency tracking,
array-item isolation, and warning-splitting independently in each adapter would mean 4 places to
keep in sync (and 4 places for the same bug to be fixed once and reintroduced three more times).
Instead, `FormController` owns that logic once, and each framework package is a thin binding
layer translating its own reactivity primitive into calls on a shared `FormController` instance.

## The 4 frontend adapter packages

Each of these is a separate npm package, in its own repository, that depends on `vali-valid` and
builds its framework-idiomatic API on top of `FormController`:

| Package | Framework | npm |
|---|---|---|
| `vali-valid-react` | React (hooks) | https://www.npmjs.com/package/vali-valid-react |
| `vali-valid-vue` | Vue (composables) | https://www.npmjs.com/package/vali-valid-vue |
| `vali-valid-svelte` | Svelte (stores) | https://www.npmjs.com/package/vali-valid-svelte |
| `vali-valid-angular` | Angular (services/reactive forms) | https://www.npmjs.com/package/vali-valid-angular |

Install whichever matches your stack alongside `vali-valid` itself:

```bash
npm install vali-valid vali-valid-react
```

Each adapter package has its own README with the framework-specific hook/composable/store API —
this guide only covers the shared `FormController` engine underneath all of them. If you're
writing a NEW frontend integration (a framework not in this list, or an internal one), build it
against `vali-valid/form`'s `FormController` directly rather than against any one existing
adapter's internals.

## `createStaleGuard` — guarding against out-of-order async results

`vali-valid/form` also exports `createStaleGuard()`, a small helper for the common
async-validation race: if a user types quickly while an async check (e.g. a uniqueness lookup) is
in flight, an older response can resolve AFTER a newer one and incorrectly overwrite the UI with
stale results. `createStaleGuard()` gives each adapter a simple token-based way to discard a
resolved async result if a newer request has since been started — see its own doc comments in
`vali-valid/form` for the exact API, since the pattern is intentionally adapter-agnostic rather
than tied to one framework's async/cancellation idiom.

## Where to go next

- [Severity](./severity.md) — the warning-aware `FormController` methods.
- [RuleSets](./rulesets.md) — scoping which checks run, useful for multi-step forms built on
  `FormController`.
- [API reference: form-controller](../../api/en/form-controller.md) — every method, in full.
