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

## Rare primitives

`vv.symbol()` / `vv.void()` / `vv.never()` — plain structural type checks, paridad with Zod:

```ts
vv.symbol().safeParse(Symbol('x'));        // success
vv.void().safeParse(undefined);            // success — rejects anything else
vv.never().safeParse('anything');          // always fails — useful as a discriminated-union
                                            // exhaustiveness check or a "this field must not exist" marker
```

`vv.functionSchema()` / `vv.instanceOf(Class)` / `vv.promise(innerSchema)` — more rare primitives,
deliberately structural-only (no call-time validation):

```ts
vv.functionSchema().safeParse(() => {});           // checks typeof === 'function' only —
                                                     // no z.function()-style .args()/.returns()
vv.instanceOf(Map).safeParse(new Map());            // input instanceof Map (subclasses pass too)
vv.promise(vv.string()).safeParse(Promise.resolve('x')); // checks input instanceof Promise only —
                                                     // the resolved value is NOT validated; the
                                                     // inner schema exists for vv.infer<> only
```

---

## `vv.codec()` — bidirectional conversion

A bidirectional alternative to `.transform()`/`.pipe()`: validates+converts `I -> O` via the
normal `.parse()`/`.safeParse()` interface, and the reverse `O -> I` via `.encode()`/`.safeEncode()`
(plus async variants `.encodeAsync()`/`.safeEncodeAsync()`):

```ts
import { vv } from 'vali-valid';

const IsoDate = vv.codec(vv.string(), vv.date(), {
  decode: (iso) => new Date(iso),
  encode: (d) => d.toISOString(),
});

IsoDate.safeParse('2026-01-01T00:00:00.000Z'); // { success: true, data: Date }
IsoDate.encode(new Date('2026-01-01T00:00:00.000Z')); // '2026-01-01T00:00:00.000Z'
```

`.refine()`/`.check()` chained onto a codec applies to the decode direction's output (`O`) only —
`.encode()` validates against `inputSchema`/`outputSchema` directly, not those checks.

---

## JSON Schema / OpenAPI export

`vv.toJSONSchema(schema)` / `vv.toOpenAPI(schema)` convert any schema to a JSON Schema Draft-07
document or an OpenAPI 3.0-style Schema Object:

```ts
import { vv } from 'vali-valid';

const UserSchema = vv.object({
  id: vv.number().int().positive(),
  email: vv.string().email(),
});

vv.toJSONSchema(UserSchema);
// { $schema: '...', type: 'object', properties: { id: {...}, email: { type: 'string', format: 'email' } }, required: [...] }

vv.toOpenAPI(UserSchema);
// same shape, nullability expressed as `nullable: true` instead of a `type` array
```

Check codes with a direct JSON Schema keyword (`minLength`, `email`, `pattern`, `numberRange`,
`arrayUnique`, etc.) map 1:1. Anything without one lands in an `x-vali-valid.checks` extension
instead of a silently-wrong mapping. Types with no JSON representation (`bigint`, `date`, `map`,
`symbol`, `function`, `promise`, `instanceOf`, `file`, `image`) get a best-effort fragment flagged
via `x-vali-valid.representable: false`. `vv.lazy()` has no `$ref`/`$defs` support — a genuinely
self-referential schema throws a clear error instead of stack-overflowing.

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
| `vali-valid/queryparams` | `queryParams()` — query-string validation with implicit string→type coercion. See [Query strings](#query-strings-vali-validqueryparams) |
| `vali-valid/server/express` | `validate()` — Express middleware. See [Backend validation](#backend-validation-vali-validserver) |
| `vali-valid/server/fastify` | `validate()` — Fastify `preHandler` hook. See [Backend validation](#backend-validation-vali-validserver) |
| `vali-valid/server/nest` | `ValiValidPipe` — NestJS `PipeTransform`. See [Backend validation](#backend-validation-vali-validserver) |
| `vali-valid/server/node` | `withValidation()` — raw Node `http` wrapper. See [Backend validation](#backend-validation-vali-validserver) |
| `vali-valid/server/koa` | `validate()` — Koa middleware. See [Backend validation](#backend-validation-vali-validserver) |
| `vali-valid/server/hapi` | `validate()` — Hapi `pre`-handler lifecycle method. See [Backend validation](#backend-validation-vali-validserver) |

All subpaths ship ESM + CJS dual builds.

---

## Query strings (vali-valid/queryparams)

Query strings are always raw text — `queryParams()` wraps a normal shape with implicit
string→type coercion, so `number()`/`boolean()`/`date()` fields work without `vv.coerce.*`:

```ts
import { number, string, boolean } from 'vali-valid';
import { queryParams, queryParamsFromSearchParams } from 'vali-valid/queryparams';

const Search = queryParams({
  page: number().int().greaterThanOrEqual(1).default(1), // "3"  -> 3
  active: boolean().default(true),                        // "false" -> false
  tags: string().array().optional(),                       // ?tags=a&tags=b -> ['a','b']
}).strict();

Search.safeParse(req.query); // Express/Fastify/Nest: already the right shape
Search.safeParse(queryParamsFromSearchParams(new URL(location.href).searchParams)); // browser
```

A value that doesn't look like the declared type fails with a dedicated `invalidQueryParam`
issue naming the parameter and the expected type — it never silently coerces to `NaN` or a wrong
value. A scalar field fed the same key twice (`?sort=asc&sort=desc`) takes the **last** value by
default; pass `{ repeatedKeyStrategy: 'first' | 'all' }` as queryParams()'s second argument to
change that (`'all'` refuses to collapse, letting the field's own type check reject the
multiplicity explicitly).

---

## Backend validation (vali-valid/server)

Six thin adapters over the same schemas — Express, Fastify, NestJS, Koa, Hapi, and raw Node
`http` — each validating `body`/`query`/`params`/`headers` independently: a source you don't
configure is never read and never shows up in the error response. On failure, every adapter
responds (or throws/short-circuits, for Nest/Hapi) with the same shape:
`{ errors: { <source>: { <field>: [<message>, ...] } } }` — exactly `ValiValidError.flatten()`'s
output, keyed by source.

**Express:**
```ts
import { validate } from 'vali-valid/server/express';

app.post('/users', validate({ body: CreateUserDto }), (req, res) => {
  res.json(req.validated.body); // already parsed/coerced
});
```

**Fastify:**
```ts
import { validate } from 'vali-valid/server/fastify';

fastify.post('/users', { preHandler: validate({ body: CreateUserDto }) }, (req, reply) => {
  reply.send(req.validated.body);
});
```

**NestJS** — one `ValiValidPipe` per parameter, the idiomatic Nest way:
```ts
import { ValiValidPipe } from 'vali-valid/server/nest';

@Post('users')
create(@Body(new ValiValidPipe(CreateUserDto)) body: vv.infer<typeof CreateUserDto>) {
  return body;
}
```
`@Headers()` reports Nest's generic `'custom'` metadata type — pass an explicit error key as the
Pipe's 2nd argument so the error response is keyed under `'headers'` instead of a generic
fallback: `new ValiValidPipe(HeadersSchema, 'headers')`.

**Raw Node `http`** — no router of its own, so route params are passed in at call time by
whatever minimal router you use (omit them entirely if you have none):
```ts
import { withValidation } from 'vali-valid/server/node';

const server = http.createServer(
  withValidation({ body: CreateUserDto }, (req, res, validated) => {
    res.end(JSON.stringify(validated.body));
  })
);
```
This adapter reads and buffers the request body itself (no framework in front of it to do that),
capped at 1,000,000 bytes by default — pass `{ maxBodyBytes: N }` as `withValidation()`'s 3rd
argument to change it. Exceeding the cap responds `413` instead of buffering further.

**Koa:**
```ts
import { validate } from 'vali-valid/server/koa';

router.post('/users', validate({ body: CreateUserDto }), (ctx) => {
  ctx.body = ctx.state.validated.body; // ctx.state is Koa's own convention for per-request data
});
```
Koa itself doesn't parse the body — add `koa-bodyparser` (or similar) ahead of this middleware,
same assumption the Express adapter makes about `express.json()`.

**Hapi** — one `pre`-handler entry per route, the idiomatic Hapi way:
```ts
import { validate } from 'vali-valid/server/hapi';

server.route({
  method: 'POST',
  path: '/users',
  options: { pre: [{ method: validate({ body: CreateUserDto }), assign: 'validated' }] },
  handler: (request) => request.pre.validated.body,
});
```
Hapi parses JSON payloads itself — no extra plugin needed, unlike Koa/Express.

Validating a query string through any of the 6 adapters composes directly with
[`queryParams()`](#query-strings-vali-validqueryparams) — pass a `queryParams(...)` schema as the
`query` source instead of a plain `object(...)` to get string→type coercion:
```ts
validate({ query: queryParams({ page: number().int() }) })
```

Express/Fastify/Koa/Hapi/raw-Node adapters have **zero runtime dependencies** — they never
`import` the `express`/`fastify`/`koa`/`@hapi/hapi` packages, only structurally-typed local
interfaces (`@hapi/hapi` is a devDependency, used only to test the Hapi adapter against the real
framework). The NestJS adapter is the one exception: `@nestjs/common` is an optional
**peerDependency** (never auto-installed) needed for the real `PipeTransform` interface.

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
