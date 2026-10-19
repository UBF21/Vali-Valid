# vali-valid v4

> Framework-agnostic TypeScript schema validation — a Zod-style `parse`/`safeParse` API with
> ~60 built-in validators, 5 locales, and zero runtime dependencies.

[![npm version](https://img.shields.io/npm/v/vali-valid?color=22d3ee&label=npm)](https://www.npmjs.com/package/vali-valid)
[![license](https://img.shields.io/npm/l/vali-valid?color=22d3ee)](https://github.com/UBF21/Vali-Valid/blob/main/LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-4f46e5)](https://www.typescriptlang.org/)

---

## What's new in v4

v4 is a ground-up, breaking rewrite. The v3 engine (`ValiValid`, `rule()`/`RuleBuilder`,
array-config validations) has been removed from the main entry point. See
[`MIGRATION.md`](./MIGRATION.md) for the full v3 → v4 upgrade path, or
[`vali-valid/compat`](#migrating-from-v3) for a transitional shim.

| | v3.1.0 | v4.0.0 |
|---|---|---|
| API shape | `new ValiValid(configs)` + array-config/`rule()` | Schema-first: `vv.object({...}).safeParse(data)` |
| Type inference | Manual `FormErrors<T>` | `vv.infer<typeof schema>` |
| Composition | Flat field list | `object`, `array`, `union`, `discriminatedUnion`, `intersection`, `tuple`, `record`, `set`, `map`, `.when()` |
| Error collection | always all errors | `criteriaMode: 'all' \| 'firstError'` |
| i18n | en, es, pt, fr, de | en, es, pt, fr, de (same locales, structural errors now localized too) |
| Forms / frameworks | React hook baked in | `vali-valid/form`'s `FormController` (framework-agnostic; adapters consume it) |

---

## Installation

```bash
npm install vali-valid
```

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
`{ success: true; data }` or `{ success: false; error }`.

### Named imports (equivalent, tree-shakes a bit better)

```ts
import { object, string, number } from 'vali-valid';

const schema = object({ id: number(), email: string().email() });
```

Every schema factory (`string`, `number`, `boolean`, `date`, `bigint`, `literal`, `enumSchema`,
`nativeEnum`, `object`, `array`, `tuple`, `record`, `setSchema`, `mapSchema`, `union`,
`discriminatedUnion`, `intersection`, `lazy`, `preprocess`, `coerce`, `file`, `image`) is also
available on the `vv` namespace under its natural name (`vv.enum`, `vv.set`, `vv.map`, ...).

---

## Coming from Zod?

A handful of thin, optional aliases exist purely to lower the switching cost — they do not
replace or deprecate the library's own method names:

- `string().min(n)` / `.max(n)` / `.length(n)`
- `array(item).min(n)` / `.max(n)` / `.length(n)`
- `number().min(n)` / `.max(n)` (inclusive, matching `z.number().min()`/`.max()` exactly)

Each alias is a one-line delegation to a canonical method — no reimplemented logic, no behavior
difference. The canonical names are what's used throughout error codes, i18n messages, and the
rest of this README, so learn those first:

- `minLength` / `maxLength` / `exactLength` (strings)
- `arrayMinLength` / `arrayMaxLength` / `arrayExactLength` (arrays)
- `greaterThanOrEqual` / `lessThanOrEqual` (numbers)

The aliases are sugar for familiarity, not a second parallel API to learn.

---

## Composing schemas

```ts
import { vv } from 'vali-valid';

const Address = vv.object({ city: vv.string().minLength(2), zip: vv.string() });

const User = vv.object({
  id: vv.number().int().positive(),
  role: vv.enum(['admin', 'user'] as const),
  address: Address,
  tags: vv.array(vv.string()).arrayMinLength(1),
  // conditional: `phone` becomes required only when role === 'admin'
  phone: vv.string().optional().when('role', { is: 'admin', then: vv.string().required() }),
});

User.safeParse({ id: 1, role: 'admin', address: { city: 'Lima', zip: '15001' }, tags: ['a'] });
// → success: false — `phone` is required because role is 'admin'
```

Other composition primitives: `vv.union([a, b])` / `a.or(b)`, `vv.intersection(a, b)` / `a.and(b)`,
`vv.discriminatedUnion('type', { click: ..., keypress: ... })`, `vv.tuple([a, b])`,
`vv.record(keySchema, valueSchema)`, `vv.set(itemSchema)`, `vv.map(keySchema, valueSchema)`,
`vv.lazy(() => Schema)` for recursive schemas.

Object schemas also support `.pick()`, `.omit()`, `.extend()`, `.merge()`, `.partial()`,
`.deepPartial()`, `.strict()` / `.passthrough()` / `.catchall(schema)` for unknown-key handling.

---

## File & Image Validation

```ts
import { vv } from 'vali-valid';

// Sync file checks (.maxSize/.minSize/.mimeType) can live inside vv.object() alongside
// regular fields and validate with plain .safeParse().
const ProfileFieldsSchema = vv.object({
  displayName: vv.string().minLength(2),
  bio: vv.string().maxLength(280).optional(),
  resume: vv.file()
    .maxSize(5 * 1024 * 1024)
    .mimeType(['application/pdf']),
});

// Dimension/aspect-ratio checks are async, so validate the image standalone (not nested
// inside vv.object() — see note below) with .safeParseAsync().
const AvatarSchema = vv.image()
  .mimeType(['image/*'])
  .minDimensions(200, 200)
  .maxDimensions(2000, 2000)
  .aspectRatio(1, 1);

const fieldsResult = ProfileFieldsSchema.safeParse({ displayName, bio, resume });
const avatarResult = await AvatarSchema.safeParseAsync(avatar);
```

`vv.file()` validates a browser `File`/`Blob` instance — or any plain object shaped like one
(`{ size, type, arrayBuffer() }`, handy in Node/tests where there's no global `File`) — by size and
MIME type: `.maxSize(bytes)`, `.minSize(bytes)`, `.mimeType(allowed)` (entries ending in `/*` match
by prefix).

`vv.image()` extends `vv.file()` with pixel-dimension checks — `.minDimensions(w, h)`,
`.maxDimensions(w, h)`, `.dimensions(w, h)`, `.aspectRatio(w, h, tolerance?)` — and this is where
vali-valid does something Zod and Valibot don't offer out of the box: dimensions are read by
parsing a handful of header bytes of the file directly (PNG IHDR chunk, GIF logical screen
descriptor, JPEG SOF marker, WEBP VP8/VP8L/VP8X chunk, BMP DIB header, SVG `width`/`height` or
`viewBox` attributes) — **no decoding the whole image, no canvas/image-bitmap API, no runtime
dependency.** Supported formats: PNG, JPEG, GIF, WEBP, BMP, SVG.

Because reading a file's bytes is inherently async on the web platform, the dimension/aspect-ratio
checks (`.minDimensions()`, `.maxDimensions()`, `.dimensions()`, `.aspectRatio()`) only run under
`.parseAsync()`/`.safeParseAsync()`, while `.maxSize()`, `.minSize()`, and `.mimeType()` only read
`size`/`type` and work with plain sync `.parse()`/`.safeParse()` too — you can mix sync and async
checks on the same `vv.image()` schema freely when it's validated standalone. A `vv.image()` with
dimension checks ALSO works nested inside `vv.object()`/`vv.array()`/etc. — every container schema
awaits nested async fields correctly under `.parseAsync()`/`.safeParseAsync()`; only the true sync
entry points (`.parse()`/`.safeParse()`) throw, guiding you to the async variant.

### Cross-field date checks

`ObjectSchema.dateAfterField()` / `.dateBeforeField()` compare two `Date` fields on the same
object without writing a custom `.superRefine()`:

```ts
const BookingSchema = vv.object({
  eventStart: vv.date(),
  eventEnd: vv.date(),
}).dateAfterField('eventEnd', 'eventStart'); // eventEnd must be after eventStart
```

---

## Async validation

Register an async rule (e.g. a uniqueness check against a database) and use `.parseAsync()` /
`.safeParseAsync()`:

```ts
import { vv, registerValidatorAsync } from 'vali-valid';

registerValidatorAsync('uniqueHandle', { asyncFn: async (v) => !(await db.handleTaken(v)) });

const schema = vv.string().check('uniqueHandle');
await schema.safeParseAsync('new-handle');
```

A schema with async rules throws a clear error if you call `.parse()`/`.safeParse()` on it by
mistake — use the `*Async` variants instead.

---

## Error collection: `criteriaMode`

By default every field's errors are collected in one pass (a key difference vs. Zod/Yup's
fail-fast default):

```ts
schema.safeParse(data, { criteriaMode: 'all' });       // default — every error
schema.safeParse(data, { criteriaMode: 'firstError' }); // stop at the first failing field
```

---

## i18n

```ts
import { vv } from 'vali-valid';

vv.setLocale('en'); // English (default)
vv.setLocale('es'); // Spanish
vv.setLocale('pt'); // Portuguese
vv.setLocale('fr'); // French
vv.setLocale('de'); // German
```

All built-in messages — including type-mismatch and structural errors (`invalid_type`, `union`,
`enum`, `literal`, etc.) — are localized. For SSR-safe, per-request locales without touching the
global setting, pass `{ locale }` to `safeParse()`:

```ts
schema.safeParse(data, { locale: 'fr' });
```

Custom/extra locales: `vv.addLocale(code, overrides)`, `vv.extendLocale(code, overrides)`,
`vv.detectLocale('es-MX')` → `'es'`.

---

## Subpaths

| Subpath | What it is |
|---|---|
| `vali-valid` | The full schema API (this README) |
| `vali-valid/form` | `FormController` — framework-agnostic form state/validation binding, used by the satellite adapter packages (`vali-valid-react`, `-vue`, `-svelte`, `-angular`) |
| `vali-valid/compat` | Transitional shim for v3 consumers — see [Migrating from v3](#migrating-from-v3) |

All subpaths ship ESM + CJS dual builds.

---

## Migrating from v3

If you're upgrading an existing v3 project, start with [`MIGRATION.md`](./MIGRATION.md). For the
fastest path, swap your import to keep existing `ValiValid`/`rule()` code working while you
migrate incrementally:

```ts
// Before (v3):
import { ValiValid, rule } from 'vali-valid';
// After (v4, transitional):
import { ValiValid, rule } from 'vali-valid/compat';
```

The compat shim covers `new ValiValid(configs)`, `.validateSync()`, `.validateFieldSync()`, and
the `rule()` chain methods `required()`/`email()`/`minLength()`/`maxLength()`. It is a
transitional aid, not a full reimplementation, and will be removed in v5 — see `MIGRATION.md` for
the full native-API mapping.

---

## ~60 built-in validators

Validators are schema methods, not a standalone enum — e.g. `vv.string().minLength(3).email()`.
Highlights by category:

- **String**: `minLength`, `maxLength`, `exactLength`, `email`, `url`, `alpha`, `alphaNumeric`, `alphaDash`, `lowerCase`, `upperCase`, `noWhitespace`, `notEmpty`, `contains`, `startsWith`, `endsWith`, `slug`, `passwordStrength`, `hexColor`, `ipv4`, `ipv6`, `uuid`, `macAddress`, `json`, `phone`, `creditCard`, `iban`, `postalCode`, `pattern`, `base64`, `dataURI`, `mimeType`, `jwt`, `semVer`, `noHTML`, `time`
- **Number**: `numberRange`, `numberPositive`, `numberNegative`, `integer`, `multipleOf`, `greaterThan`/`lessThan`/`greaterThanOrEqual`/`lessThanOrEqual`, `precision`, `finite`, `port`
- **Date**: `minDate`, `maxDate`, `futureDate`, `pastDate`, `dateAfter`/`dateBefore`
- **Array**: `arrayMinLength`, `arrayMaxLength`, `arrayExactLength`, `arrayUnique`, `arrayContains`
- **File/Image**: `maxSize`, `minSize`, `mimeType`, `minDimensions`, `maxDimensions`, `dimensions`, `aspectRatio` — see [File & Image Validation](#file--image-validation)
- **Cross-field**: `.when()` for conditional schemas; `.dateAfterField()`/`.dateBeforeField()` for date comparisons between two fields; `registerValidator`/`registerValidatorAsync` for custom plugins

Full predicate list: `src/validators/*.ts`.

---

## Author

**Felipe Rafael Montenegro Morriberon**
[https://fm-portafolio.netlify.app/](https://fm-portafolio.netlify.app/)

## License

MIT — [UBF21/Vali-Valid](https://github.com/UBF21/Vali-Valid)
