# API reference — i18n & configuration

Module-level singletons and the custom-validator registry. See
[i18n](../../guides/en/i18n.md) and [Dates and timezones](../../guides/en/dates-and-timezones.md)
for full guides — this page is signatures only.

## Locale

```ts
type Locale = 'en' | 'es' | 'pt' | 'fr' | 'de';

function setLocale(locale: Locale): void
function getLocale(): Locale // default: 'en'

function addLocale(code: string, overrides: Partial<Record<string, string | ((params?: Record<string, unknown>) => string)>>): void
function extendLocale(code: Locale | string, overrides: Partial<Record<string, string | ((params?: Record<string, unknown>) => string)>>): void
function detectLocale(code: string): string // e.g. 'es-MX' -> 'es'; unregistered base -> 'en'
```

`setLocale()` mutates shared module state — not SSR-safe (see the guide). `addLocale()`/
`extendLocale()` throw if `code` is `'__proto__'`/`'constructor'`/`'prototype'`.

Per-call, SSR-safe alternative — pass `locale` as part of `ParseOptions`:

```ts
schema.safeParse(data, { locale: 'fr' });
```

## Display name resolver

```ts
function setDisplayNameResolver(resolver: (field: string) => string): void
function getDisplayNameResolver(): (field: string) => string // default: identity
```

Only affects checks that interpolate a SIBLING field's name into their own message text —
currently `ObjectSchema.dateAfterField()`/`.dateBeforeField()`. Never affects an issue's `path`.
Same SSR caveat as `setLocale()`.

## Timezone

```ts
function setDefaultTimezone(tz: string | undefined): void
function getDefaultTimezone(): string | undefined
```

Process-wide default for every calendar-aware date check's `options.timezone` when omitted per
call. `undefined` (the default) falls back to the JS runtime's own local timezone. See
[Dates and timezones](../../guides/en/dates-and-timezones.md) for the full resolution order.

## Custom validator registry

```ts
interface RuleEntry {
  fn?: (value: unknown, ...args: unknown[]) => boolean;
  asyncFn?: (value: unknown, ...args: unknown[]) => Promise<boolean>;
  group?: string; // informational only — does not restrict usage to a schema type
}

function registerValidator(name: string, entry: Omit<RuleEntry, 'asyncFn'> & { fn: NonNullable<RuleEntry['fn']> }): void
function registerValidatorAsync(name: string, entry: Omit<RuleEntry, 'fn'> & { asyncFn: NonNullable<RuleEntry['asyncFn']> }): void
```

Registers a validator callable via `.check(name, ...args)` on any schema (see
[modifiers: `.check()`](./modifiers.md#checkname-args)). Overwrites any existing entry with the
same name, including built-ins — pick names that won't collide with library-reserved ones.
`registerValidatorAsync()`-registered rules make any schema that `.check()`s them async-only.

```ts
registerValidator('employeeId', {
  fn: (value) => typeof value === 'string' && /^ACME-\d{5}$/.test(value),
  group: 'string',
});
vv.string().check('employeeId');
```

`.check()` has no dedicated message parameter — register a locale message for `name` via
`addLocale()`/`extendLocale()` if you want something other than the key itself as the failure
message.

## Internal helpers (not part of the public API)

Two small helpers back the behavior above but are not exported from any public subpath — noted
here only so their behavior is documented somewhere, not as something you can `import`:

- **"Is this blocking?"** — every `safeParse()`/`safeParseAsync()` call decides `success: true`
  vs. `false` via one rule: at least one issue with `severity` omitted or `'error'`. See
  [Severity](../../guides/en/severity.md).
- **Grouping by path** — `ValiValidError.flatten()`/`.flattenWarnings()` and
  `FormController.flattenWarnings()` all group issues into `{ 'address.zip': [...] }` the same
  way internally; use those public methods rather than reimplementing the grouping yourself.

## Where to go next

- [i18n guide](../../guides/en/i18n.md) — full walkthrough with examples.
- [Dates and timezones guide](../../guides/en/dates-and-timezones.md) — timezone resolution
  order in context.
- [Modifiers](./modifiers.md) — `.check()`'s full behavior.
