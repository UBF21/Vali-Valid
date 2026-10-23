# API reference — Primitives

Covers `vv.string()`, `vv.number()`, `vv.boolean()`, `vv.date()`, `vv.bigint()`,
`vv.literal()`, `vv.enum()`, `vv.nativeEnum()`, and `vv.symbol()`/`vv.void()`/`vv.never()`/
`vv.functionSchema()`/`vv.instanceOf()`/`vv.promise()`. All chain methods below return `this`
(the same instance — see [Core concepts](../../guides/en/core-concepts.md) for why that matters)
unless noted otherwise.

## String

```ts
vv.string(): StringSchema
```

Mutators run first and feed their result into every check — `.trim().minLength(3)` measures the
trimmed string.

| Method | Signature | Description |
|---|---|---|
| `.trim()` | `(): this` | Trims the string before any check runs. |
| `.toLowerCase()` | `(): this` | Lowercases before any check runs. |
| `.toUpperCase()` | `(): this` | Uppercases before any check runs. |
| `.required(msg?)` | `(msg?: string): this` | Fails on an empty string. |
| `.minLength(min, msg?)` | `(min: number, msg?: string): this` | Fails unless `length >= min`. |
| `.maxLength(max, msg?)` | `(max: number, msg?: string): this` | Fails unless `length <= max`. |
| `.exactLength(n, msg?)` | `(n: number, msg?: string): this` | Fails unless `length === n`. |
| `.email(msg?)` | `(msg?: string): this` | Fails unless it looks like an email address. |
| `.url(msg?)` | `(msg?: string): this` | Fails unless it's a valid URL. |
| `.alpha(msg?)` | `(msg?: string): this` | Letters only. |
| `.alphaNumeric(msg?)` | `(msg?: string): this` | Letters and digits only. |
| `.alphaDash(msg?)` | `(msg?: string): this` | Letters, digits, `-`, `_` only. |
| `.lowerCase(msg?)` | `(msg?: string): this` | Already fully lowercase. |
| `.upperCase(msg?)` | `(msg?: string): this` | Already fully uppercase. |
| `.noWhitespace(msg?)` | `(msg?: string): this` | No whitespace characters. |
| `.notEmpty(msg?)` | `(msg?: string): this` | Not an empty/whitespace-only string. |
| `.contains(needle, msg?)` | `(needle: string, msg?: string): this` | Contains `needle`. |
| `.startsWith(prefix, msg?)` | `(prefix: string, msg?: string): this` | Starts with `prefix`. |
| `.endsWith(suffix, msg?)` | `(suffix: string, msg?: string): this` | Ends with `suffix`. |
| `.slug(msg?)` | `(msg?: string): this` | Valid URL-slug format. |
| `.passwordStrength(msg?)` | `(msg?: string): this` | Meets a baseline password-strength bar. |
| `.hexColor(msg?)` | `(msg?: string): this` | Valid `#rgb`/`#rrggbb` hex color. |
| `.ipv4(msg?)` | `(msg?: string): this` | Valid IPv4 address. |
| `.ipv6(msg?)` | `(msg?: string): this` | Valid IPv6 address. |
| `.uuid(version?, msg?)` | `(version?: 1 \| 3 \| 4 \| 5 \| 7 \| 'any', msg?: string): this` | Valid UUID, optionally pinned to a specific version (default: any). |
| `.macAddress(msg?)` | `(msg?: string): this` | Valid MAC address. |
| `.json(msg?)` | `(msg?: string): this` | Parses as valid JSON. |
| `.phone(msg?)` | `(msg?: string): this` | Looks like a phone number. |
| `.creditCard(msg?)` | `(msg?: string): this` | Passes a credit-card checksum. |
| `.iban(msg?)` | `(msg?: string): this` | Valid IBAN. |
| `.postalCode(country, msg?)` | `(country: string, msg?: string): this` | Looks like a postal code for `country`. |
| `.pattern(regex, msg?)` | `(regex: RegExp, msg?: string): this` | Matches a custom regex. |
| `.base64(msg?)` | `(msg?: string): this` | Valid base64. |
| `.dataURI(msg?)` | `(msg?: string): this` | Valid `data:` URI. |
| `.mimeType(allowed, msg?)` | `(allowed: string[], msg?: string): this` | Matches one of `allowed` (entries ending `/*` match by prefix). |
| `.jwt(msg?)` | `(msg?: string): this` | Structurally valid JWT (3 base64url segments). |
| `.digitsOnly(msg?)` | `(msg?: string): this` | Digits only. |
| `.semVer(msg?)` | `(msg?: string): this` | Valid semantic version string. |
| `.noHTML(msg?)` | `(msg?: string): this` | Contains no HTML tags. |
| `.min(n, msg?)` | *alias* | Delegates to `.minLength(n, msg)` — for Zod familiarity. |
| `.max(n, msg?)` | *alias* | Delegates to `.maxLength(n, msg)`. |
| `.length(n, msg?)` | *alias* | Delegates to `.exactLength(n, msg)`. |

```ts
vv.string().trim().minLength(3).email();
vv.string().uuid().safeParse('not-a-uuid'); // { success: false, ... }
```

## Number

```ts
vv.number(): NumberSchema
```

`NaN` is always rejected at the type-check stage — it never reaches any chained check.

| Method | Signature | Description |
|---|---|---|
| `.int(msg?)` | `(msg?: string): this` | Fails unless the value is an integer. |
| `.positive(msg?)` | `(msg?: string): this` | Fails unless `value > 0` (zero is not positive). |
| `.negative(msg?)` | `(msg?: string): this` | Fails unless `value < 0` (zero is not negative). |
| `.multipleOf(n, msg?)` | `(n: number, msg?: string): this` | Fails unless `value` is a multiple of `n`. |
| `.numberRange(min, max, msg?)` | `(min: number, max: number, msg?: string): this` | Fails unless `min <= value <= max`. |
| `.greaterThan(n, msg?)` | `(n: number, msg?: string): this` | `value > n` (exclusive). |
| `.lessThan(n, msg?)` | `(n: number, msg?: string): this` | `value < n` (exclusive). |
| `.greaterThanOrEqual(n, msg?)` | `(n: number, msg?: string): this` | `value >= n` (inclusive). |
| `.lessThanOrEqual(n, msg?)` | `(n: number, msg?: string): this` | `value <= n` (inclusive). |
| `.precision(n, msg?)` | `(n: number, msg?: string): this` | At most `n` decimal places. |
| `.finite(msg?)` | `(msg?: string): this` | Rejects `Infinity`/`-Infinity`. |
| `.port(msg?)` | `(msg?: string): this` | Valid TCP/UDP port number (0–65535). |
| `.min(n, msg?)` | *alias* | Delegates to `.greaterThanOrEqual(n, msg)` — matches `z.number().min()` exactly. |
| `.max(n, msg?)` | *alias* | Delegates to `.lessThanOrEqual(n, msg)`. |

```ts
vv.number().int().positive().lessThanOrEqual(100);
```

## Boolean

```ts
vv.boolean(): BooleanSchema
```

No coercion — only literal `true`/`false` pass. (For string→boolean coercion, see
[`vv.coerce.boolean()`](./composition.md#coerce) or `queryParams()` for query strings.) No
additional chain methods beyond the base `Schema` ones (`.refine()`, `.optional()`, ...).

## Date

```ts
vv.date(): DateSchema
```

See [Dates and timezones](../../guides/en/dates-and-timezones.md) for the full guide and
resolution order. Summary of chain methods:

| Method | Signature |
|---|---|
| `.minDate(min, msg?)` | `(min: Date, msg?: string): this` |
| `.maxDate(max, msg?)` | `(max: Date, msg?: string): this` |
| `.futureDate(msg?)` | `(msg?: string): this` |
| `.pastDate(msg?)` | `(msg?: string): this` |
| `.dateAfter(ref, msg?)` | `(ref: Date, msg?: string): this` |
| `.dateBefore(ref, msg?)` | `(ref: Date, msg?: string): this` |
| `.minAge(years, msg?, options?)` | `(years: number, msg?: string, options?: { timezone?: string }): this` |
| `.maxAge(years, msg?, options?)` | same shape |
| `.dateBetween(from, to, msg?)` | `(from: Date, to: Date, msg?: string): this` |
| `.isWeekday(msg?, options?)` | `(msg?: string, options?: { timezone?: string }): this` |
| `.isWeekend(msg?, options?)` | same shape |
| `.withinNext(ms, msg?)` | `(ms: number, msg?: string): this` |
| `.withinLast(ms, msg?)` | `(ms: number, msg?: string): this` |
| `.isToday(msg?, options?)` | `(msg?: string, options?: { timezone?: string }): this` |

```ts
vv.date().minAge(18).maxAge(120, undefined, { timezone: 'America/Lima' });
```

## BigInt

```ts
vv.bigint(): BigIntSchema
```

No coercion from `number`/`string` — only an actual `bigint` literal (e.g. `5n`) passes. No
additional chain methods beyond the base `Schema` ones.

## Literal

```ts
vv.literal<T extends string | number | boolean>(value: T): LiteralSchema<T>
```

Valid only for a single exact value, compared with `===`:

```ts
vv.literal('admin').safeParse('admin'); // success
vv.literal(42).safeParse(42);           // success
```

## Enum

```ts
vv.enum<T extends readonly [string, ...string[]]>(values: T): EnumSchema<T>
```

```ts
const Role = vv.enum(['admin', 'user'] as const);
type Role = vv.infer<typeof Role>; // 'admin' | 'user'
```

## Native enum

```ts
vv.nativeEnum<T extends Record<string, string | number>>(enumObject: T): NativeEnumSchema<T>
```

Validates against a real TypeScript `enum`:

```ts
enum Status { Active = 'active', Inactive = 'inactive' }
const StatusSchema = vv.nativeEnum(Status);
```

## Rare primitives

Structural-only type checks — paridad with Zod's own rare primitives, deliberately with no
call-time validation beyond `typeof`/`instanceof`:

| Factory | Checks | Example |
|---|---|---|
| `vv.symbol()` | `typeof value === 'symbol'` | `vv.symbol().safeParse(Symbol('x'))` |
| `vv.void()` | `value === undefined` (rejects anything else) | `vv.void().safeParse(undefined)` |
| `vv.never()` | always fails | exhaustiveness checks, "this field must not exist" markers |
| `vv.functionSchema()` | `typeof value === 'function'` only — no `.args()`/`.returns()` | `vv.functionSchema().safeParse(() => {})` |
| `vv.instanceOf(Class)` | `value instanceof Class` (subclasses pass) | `vv.instanceOf(Map).safeParse(new Map())` |
| `vv.promise(innerSchema)` | `value instanceof Promise` only — the resolved value is NOT validated; `innerSchema` exists for `vv.infer<>` only | `vv.promise(vv.string())` |

## Where to go next

- [Collections](./collections.md) — object/array/tuple/record/set/map.
- [Modifiers](./modifiers.md) — `.optional()`, `.refine()`, `.transform()`, and the rest of the
  base `Schema` chain shared by every primitive above.
