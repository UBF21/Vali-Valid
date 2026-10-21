# Migrating from vali-valid v3 to v4

v4 replaces the flat forms engine with a schema-first core (`parse`/`safeParse`/`vv.infer`). This guide
covers the common paths; see the design spec (`docs/superpowers/specs/2026-10-16-vali-valid-v4-rewrite-design.md`)
for the full picture.

## Quick path: `vali-valid/compat`

If you just want your v3 code to keep working while you migrate incrementally:

```ts
// Before (v3):
import { ValiValid, rule } from 'vali-valid';
// After (v4, transitional):
import { ValiValid, rule } from 'vali-valid/compat';
```

The compat shim covers `new ValiValid(configs)`, `.validateSync()`, `.validateFieldSync()`, and the
`rule()` chain methods `required()`/`email()`/`minLength()`/`maxLength()`. **It does not cover every
v3 validator or engine method** — it is a transitional aid, not a full reimplementation, and it will be
removed in v5. For anything beyond this subset, migrate that field to the v4 native API below.

All of `RuleBuilder`, `rule()`, and `ValiValid` are marked `@deprecated` in their TypeScript types, so
your IDE (VS Code, etc.) will flag them with a strikethrough/deprecation warning wherever they're used.

## Native v4 API

| v3 | v4 |
|---|---|
| `new ValiValid([{ field, validations }])` | `vv.object({ field: vv.string()... })` |
| `engine.validateSync(data)` → `FormErrors<T>` | `schema.safeParse(data)` → `{ success, data }` or `{ success: false, error }`; use `error.flatten()` for the old flat shape |
| `rule().required().email().build()` | `vv.string().required().email()` |
| `FormErrors<T>` (`string[] \| null` per field) | `error.flatten()` → same shape |

## Forms / React / Vue / Svelte / Angular

The satellite framework packages (`vali-valid-react`, `-vue`, `-svelte`, `-angular`, separate repos)
are being rewritten to consume `vali-valid/form`'s `FormController` instead of the v3 engine.

- `vali-valid-react` — done (`useValiValid` + `useQueryParams`, v2.0.0, major bump from `1.0.2` for
  the breaking rewrite — see that repo's `CHANGELOG.md`).
- `-vue` / `-svelte` / `-angular` — not yet started.
