# vali-valid

> Schema validation for TypeScript — a Zod-style `parse`/`safeParse` API, ~60 built-in
> validators, 5 locales, zero runtime dependencies, and first-party adapters for 6 server
> frameworks plus 4 frontend frameworks.

[![npm version](https://img.shields.io/npm/v/vali-valid?color=22d3ee&label=npm)](https://www.npmjs.com/package/vali-valid)
[![license](https://img.shields.io/npm/l/vali-valid?color=22d3ee)](https://github.com/UBF21/Vali-Valid/blob/main/LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-4f46e5)](https://www.typescriptlang.org/)

🇬🇧 English | [🇪🇸 Español](./README.es.md)

---

## Why vali-valid

vali-valid covers the same ground as Zod/Yup/Valibot — schema-first validation with full type
inference — plus a handful of things built specifically for real forms and real APIs, not just
type-checking an object shape.

### Severity — warnings that don't block the parse

Most validators are binary: pass or fail. vali-valid lets a check be non-blocking, so a form can
show "this password is weak" without stopping the user from submitting it:

```ts
import { vv } from 'vali-valid';

const PasswordSchema = vv.string()
  .minLength(8) // blocking — error by default
  .refine((pw) => /[A-Z]/.test(pw), 'Consider adding an uppercase letter', { severity: 'warning' });

const result = PasswordSchema.safeParse('longenough');
// result.success === true — the warning rides along without failing the parse:
// result.warnings === [{ message: 'Consider adding an uppercase letter', severity: 'warning', ... }]
```

### RuleSets — one schema, different checks per step

A multi-step wizard or a partial-update endpoint usually needs a different subset of a field's
own rules active per step, without hand-maintaining a separate schema per step:

```ts
const SignupSchema = vv.object({
  email: vv.string().email(),
  password: vv.string()
    .minLength(8)
    .refine((pw) => pw.length >= 8, 'Too short', { ruleSet: 'step1' })
    .refine((pw) => /\d/.test(pw), 'Needs a digit', { ruleSet: 'step2' }),
});

SignupSchema.safeParse(data, { ruleSets: ['step1'] }); // only step1-tagged .refine() checks run
```

Tagging with `{ ruleSet: '...' }` is available on `.refine()`/`.superRefine()` — the built-in
named validators (`.minLength()`, `.email()`, etc.) always run regardless of `ruleSets`.

### Calendar-aware date validators, with real timezone support

`minAge()`/`maxAge()`/`dateBetween()`/`isWeekday()`/`isWeekend()`/`withinNext()`/`withinLast()`/
`isToday()` — each accepts a per-call IANA `timezone`, or falls back to a process-wide default:

```ts
vv.setDefaultTimezone('America/Lima');

const BirthdateSchema = vv.date().minAge(18); // "at least 18, as of today in Lima time"
vv.date().isWeekday(undefined, { timezone: 'Europe/Madrid' }); // overrides the default for this call
```

### RFC 7807 error responses, for every backend adapter

```ts
import { validate } from 'vali-valid/server/express';

app.post('/users', validate({ body: CreateUserDto }, { problemDetails: true }), (req, res) => {
  res.json(req.validated.body);
});
// On failure: 400, Content-Type: application/problem+json
// { type: 'about:blank', title: 'Validation Failed', status: 400, detail: '...', errors: {...} }
```

Every one of the 6 server adapters (`vali-valid/server/<name>`) accepts this same
`{ problemDetails: true }` option to opt into the RFC 7807 shape directly.

### i18n with a display-name resolver for cross-field messages

5 locales (en/es/pt/fr/de), including every structural error (`invalid_type`, `union`, `enum`,
...) — and a resolver so a cross-field message can show a human label instead of a raw field key:

```ts
vv.setDisplayNameResolver((field) => ({ startDate: 'Start Date' }[field] ?? field));

vv.object({ startDate: vv.date(), endDate: vv.date() })
  .dateAfterField('endDate', 'startDate');
// message interpolates "Start Date", not "startDate"
```

### First-party adapters for 6 server frameworks and 4 frontend frameworks

Express, Fastify, Koa, Hapi, raw Node `http`, and NestJS each get a thin, zero-dependency adapter
(`vali-valid/server/<name>`) built on the exact same schemas. On the frontend, `FormController`
(`vali-valid/form`) is the shared engine behind the `vali-valid-react`, `vali-valid-vue`,
`vali-valid-svelte`, and `vali-valid-angular` packages — write your schema once, use it on the
server and in every frontend framework you ship.

---

## vali-valid vs. Zod / Yup / Valibot

| | vali-valid | Zod | Yup | Valibot |
|---|---|---|---|---|
| Schema-first + full TS inference | Yes | Yes | Partial | Yes |
| Zero runtime dependencies | Yes | Yes | No | Yes |
| Non-blocking warnings (`severity`) | Yes | No | No | No |
| Per-step rule tagging (`ruleSets`) | Yes | No | No | No |
| Calendar-aware date checks w/ timezone | Yes (built-in) | No (custom `.refine()`) | No (custom test) | No (custom) |
| RFC 7807 `toProblemDetails()` | Yes (built-in) | No | No | No |
| Built-in i18n, 5 locales | Yes (built-in) | Community package | Community package | Community package |
| First-party server framework adapters | Yes (6, built-in) | No (community) | No | No |
| First-party frontend form controller + adapters | Yes (`vali-valid/form` + 4 packages) | No (community) | Formik/RHF integration only | No |
| Image dimension/aspect-ratio checks, no decode | Yes (built-in) | No | No | No |
| JSON Schema / OpenAPI export | Yes (built-in) | Via `zod-to-json-schema` | No | Via `@valibot/to-json-schema` |

This table compares built-in, first-party capability — any of these gaps can usually be closed
with a community package or a few lines of custom code in the other libraries too. Where
vali-valid differs is that these all ship in the core package with no extra install.

---

## Installation

```bash
npm install vali-valid
```

Requires Node >=14. TypeScript 5.5+ recommended for the type inference in these docs, though
vali-valid works with any reasonably modern TS version.

---

## Quick start

```ts
import { vv } from 'vali-valid';

const LoginSchema = vv.object({
  email: vv.string().email(),
  password: vv.string().minLength(8),
});

type Login = vv.infer<typeof LoginSchema>;

const result = LoginSchema.safeParse({ email: 'bad', password: '123' });
if (!result.success) {
  console.log(result.error.flatten());
  // { email: ['Does not have email format.'], password: ['The field must have at least 8 characters.'] }
} else {
  const data: Login = result.data; // fully typed
}
```

`parse()` throws a `ValiValidError` on failure; `safeParse()` never throws and returns
`{ success: true, data }` or `{ success: false, error }`. See the
[Quickstart guide](./docs/guides/en/quickstart.md) for the full walkthrough.

---

## Core concepts

- **[Quickstart](./docs/guides/en/quickstart.md)** — install, first schema, `parse` vs
  `safeParse`, `vv.infer<>`.
- **[Core concepts](./docs/guides/en/core-concepts.md)** — schemas are immutable/chainable,
  `Issue`/`ValiValidError`, `criteriaMode`.
- **[Coming from Zod](./docs/guides/en/migration-from-zod.md)** — side-by-side Zod → vali-valid
  equivalents.
- **[RuleSets](./docs/guides/en/rulesets.md)** — the multi-step wizard pattern, worked example.
- **[Severity](./docs/guides/en/severity.md)** — warnings vs. errors, `hasBlockingIssues()`.
- **[Dates and timezones](./docs/guides/en/dates-and-timezones.md)** — every date validator,
  timezone resolution order.
- **[Problem Details (RFC 7807)](./docs/guides/en/problem-details.md)** — `toProblemDetails()`,
  which adapters support it.
- **[i18n](./docs/guides/en/i18n.md)** — `setLocale()`, `DisplayNameResolver`, the 5 locales.
- **[Server adapters](./docs/guides/en/server-adapters.md)** — overview of all 6 backend adapters.
- **[Forms and frontend adapters](./docs/guides/en/forms-and-frontend-adapters.md)** —
  `FormController` and the 4 framework packages built on it.

Object schemas also support `.pick()`, `.omit()`, `.extend()`, `.merge()`, `.partial()`,
`.deepPartial()`, `.strict()`/`.passthrough()`/`.catchall(schema)` for unknown-key handling, and
`.dateAfterField()`/`.dateBeforeField()` for cross-field date comparisons. Other composition
primitives: `vv.union([a, b])`/`a.or(b)`, `vv.intersection(a, b)`/`a.and(b)`,
`vv.discriminatedUnion('type', {...})`, `vv.tuple([a, b])`, `vv.record(keySchema, valueSchema)`,
`vv.set(itemSchema)`, `vv.map(keySchema, valueSchema)`, `vv.lazy(() => Schema)` for recursion,
`.when()`/`.switchOn()` for conditional schemas, and `vv.codec()` for bidirectional
decode/encode. Full reference: [API docs](./docs/api/en/).

---

## File & image validation

```ts
const ProfileFieldsSchema = vv.object({
  displayName: vv.string().minLength(2),
  resume: vv.file().maxSize(5 * 1024 * 1024).mimeType(['application/pdf']),
});

const AvatarSchema = vv.image()
  .mimeType(['image/*'])
  .minDimensions(200, 200)
  .aspectRatio(1, 1);

const avatarResult = await AvatarSchema.safeParseAsync(avatarFile);
```

`vv.image()` reads pixel dimensions directly from a file's header bytes (PNG/JPEG/GIF/WEBP/
BMP/SVG) — no decoding the whole image, no canvas/image-bitmap API, no runtime dependency. See
[`docs/api/en/file-and-image.md`](./docs/api/en/file-and-image.md).

---

## Backend validation — `vali-valid/server/*`

Six thin adapters over the same schemas — Express, Fastify, Koa, Hapi, raw Node `http`, and
NestJS — each validating `body`/`query`/`params`/`headers` independently:

```ts
import { validate } from 'vali-valid/server/express';

app.post('/users', validate({ body: CreateUserDto }), (req, res) => {
  res.json(req.validated.body);
});
```

Express/Fastify/Koa/Hapi/raw-Node adapters ship with **zero runtime dependencies**; the NestJS
adapter's only dependency, `@nestjs/common`, is an optional peerDependency. See the
[server adapters guide](./docs/guides/en/server-adapters.md).

---

## Forms — `vali-valid/form`

`FormController` wraps an `ObjectSchema` with per-field validation, cross-field dependency
tracking, and warning-aware helpers for a controlled-input form. It's framework-agnostic — the
`vali-valid-react`, `vali-valid-vue`, `vali-valid-svelte`, and `vali-valid-angular` packages each
build their hooks/composables/stores on top of it. See the
[forms and frontend adapters guide](./docs/guides/en/forms-and-frontend-adapters.md).

---

## Documentation

📖 **Live docs site:** [vali-valid-docs.netlify.app/docs/getting-started](https://vali-valid-docs.netlify.app/docs/getting-started)

- **Guides** (conceptual, one topic at a time): [live](https://vali-valid-docs.netlify.app/docs/core/guides/quickstart) ·
  [English](./docs/guides/en/) · [Español](./docs/guides/es/)
- **API reference** (every public export, grouped by area): [live](https://vali-valid-docs.netlify.app/docs/core/api/primitives) ·
  [English](./docs/api/en/) · [Español](./docs/api/es/)
- **Migrating from v3**: [`MIGRATION.md`](./MIGRATION.md) — v4 is a breaking, schema-first
  rewrite of the old `ValiValid`/`rule()` engine; [`vali-valid/compat`](./MIGRATION.md) is a
  transitional shim for existing v3 code.

---

## Contributing

Issues and pull requests are welcome at
[github.com/UBF21/Vali-Valid](https://github.com/UBF21/Vali-Valid). Please run
`npm run typecheck` and `npm test` before opening a PR.

## Author

**Felipe Rafael Montenegro Morriberon**
[https://fm-portafolio.netlify.app/](https://fm-portafolio.netlify.app/)

## License

MIT — [UBF21/Vali-Valid](https://github.com/UBF21/Vali-Valid)
