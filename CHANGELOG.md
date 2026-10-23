# Changelog

All notable changes to vali-valid are documented here.
Format: [Keep a Changelog](https://keepachangelog.com/en/1.0.0/)

## [4.7.4] — 2026-10-23

### Added
- `FormController.validateArrayItemWithWarnings()`/`.validateArrayItemWithWarningsAsync()` — like
  `validateArrayItem()`/`.validateArrayItemAsync()`, but returns `{ errors: string[] | null;
  warnings: string[] }` from a single parse call, mirroring `validateFieldWithWarnings()` for
  array items. Previously a warning-only array item (no blocking error at all) was indistinguishable
  from a fully clean one — `validateArrayItem()` returned `null` either way, and also incorrectly
  folded a warning-severity issue into its error messages when mixed with a blocking error on the
  same item (same bug class `validateField()` had before the v4.7.2 fix). `validateArrayItem()`/
  `.validateArrayItemAsync()` now delegate to the new methods' `.errors`, so they no longer mix
  warnings into their returned errors either.

## [4.7.3] — 2026-10-23

### Fixed
- An invalid `options.timezone` string (e.g. `'Not/A/Zone'`) passed to `minAge()`/`maxAge()`/
  `dateBetween()`/`isWeekday()`/`isWeekend()`/`withinNext()`/`withinLast()`/`isToday()` made
  `Intl.DateTimeFormat` throw a `RangeError`, which `Schema._invokeParse()`'s stack-overflow guard
  mislabeled as `max_depth_exceeded` ("input is too deeply nested") — a completely misleading
  error for what is actually a bad timezone string. Now reported as its own
  `invalid_check_configuration` issue, carrying the real error message. Found via adversarial
  stress testing.
- `FormController.validateField()`/`.validateFieldAsync()`/`.validateFieldWithWarnings()`/
  `.validateFieldWithWarningsAsync()` re-validated the ENTIRE object schema just to read off one
  field's issues — correct for `.when()` (which needs sibling values via `ctx.parent`), but it
  meant validating any field awaited every OTHER field's async checks too: one slow async
  validator anywhere in the form made every other field feel laggy by that same amount. Now
  scoped to `schema.pick([field])` when the root schema has no object-level cross-field
  `.refine()`/`.superRefine()` of its own (falls back to the full-object parse otherwise, since a
  root-level check needs the complete sibling data). `.when()`-dependent fields are unaffected —
  `ctx.parent` still carries the full raw input regardless of which keys are in the picked shape.
  Found via adversarial stress testing against the Svelte adapter.

## [4.7.2] — 2026-10-23

### Fixed
- `FormController.validateField()`/`.validateFieldAsync()` incorrectly mixed a `'warning'`/
  `'info'`-severity (Severity, v4.6.0) issue into the returned error messages for a field — a
  check with ONLY a non-blocking warning on a field was invisible entirely (the field reported no
  error, correctly, but a MIXED error+warning on the same field had the warning's message folded
  in as if it were a blocking error too). Found while wiring Severity support into the framework
  adapters. `ValiValidError.flatten()` had the same gap — a warning mixed with a blocking error on
  the same field showed up in the error map too.

### Added
- `FormController.validateFieldWithWarnings()`/`.validateFieldWithWarningsAsync()` — like
  `validateField()`, but returns `{ errors: string[] | null; warnings: string[] }` from a single
  parse call, so a form adapter doesn't have to re-parse to get both.
- `FormController.flattenWarnings(result)` — like `.flatten()`, but for the non-blocking subset;
  works on a SUCCESS result too (unlike `.flatten()`, which only has anything to show on failure).
- `ValiValidError.flattenWarnings()` — same grouping as `.flatten()`, for `.warnings` instead of
  the blocking subset.
- `flattenIssues(issues)` — the shared grouping helper both of the above now go through, exported
  from `core/error.ts` for any consumer that already has a flat `Issue[]` and wants the same
  `{ <path>: string[] }` shape without going through a `ValiValidError`.
- **All 6 server adapters now surface Severity's non-blocking warnings**, not just errors:
  `ValidationOutcome` (`server/core.ts`) gained an optional `warnings` field (grouped by
  source then field, same shape as `errors`), and each adapter threads it through to wherever it
  already exposes validated data/errors — `req.validated` gains a sibling `req.validatedWarnings`
  (Express/Fastify), `ctx.state.validatedWarnings` (Koa), the raw-Node handler's new 4th argument
  (Node), and the failure body's `warnings` key (all 6, plus `toProblemDetails()`'s envelope).
  **Known limitation on 2 adapters:** Hapi's `pre` mechanism and Nest's `ValiValidPipe` both
  return/inject their SUCCESS value verbatim as the final parameter — there's no sibling slot to
  attach warnings to without changing that value's shape for every existing consumer, so
  success-path warnings aren't exposed there (failure-path warnings work on both, same as every
  other adapter) — documented inline at each call site.

## [4.7.1] — 2026-10-23

### Added
- **Timezone support for the 5 calendar-aware date checks** (`minAge()`/`maxAge()`/`isWeekday()`/
  `isWeekend()`/`isToday()`) — each now takes an `options?.timezone` (IANA name, e.g.
  `'America/Lima'`) resolved via `Intl.DateTimeFormat` (no timezone-data dependency — relies on
  the JS engine's built-in ICU data). Resolution order: explicit `options.timezone` → the new
  global `setDefaultTimezone()`/`getDefaultTimezone()` (same mutable-singleton pattern and SSR
  caveat as `setLocale()`) → `undefined`, meaning the JS runtime's own local timezone — the exact
  pre-v4.7.1 behavior, unchanged for every existing call site. `dateBetween()`/`withinNext()`/
  `withinLast()` compare absolute instants, not calendar days, so they were untouched — no
  timezone parameter applies to them. Closes a real gap flagged right after shipping v4.7.0's date
  checks: a backend running in UTC validating "is this today?"/"is this a weekday?" for a user in
  a different timezone could silently disagree with that user's own calendar day.

## [4.7.0] — 2026-10-23

### Added
- **Date validators**, ported from a sibling FluentValidation-style C# library's date rules —
  `date().minAge(years)` / `.maxAge(years)` (age checks against a birthdate), `.dateBetween(from, to)`
  (inclusive range, a convenience over chaining `.minDate()`/`.maxDate()`), `.isWeekday()` /
  `.isWeekend()`, `.withinNext(ms)` / `.withinLast(ms)` (relative time windows — e.g. "expires
  within 7 days"), `.isToday()`. All 5 locales (en/es/pt/fr/de) got matching messages.
- **`setDisplayNameResolver(fn)` / `getDisplayNameResolver()`** — a global transform (same
  mutable-singleton pattern and SSR caveat as `setLocale()`) applied to a sibling field's name
  before it's interpolated into a message — e.g. `'startDate'` → `'Start Date'`. Only affects
  `ObjectSchema.dateAfterField()`/`.dateBeforeField()`'s default message today (the only 2 checks
  that currently interpolate another field's name); an explicit `msg` argument bypasses it
  entirely, same as it already bypasses i18n.
- **RFC 7807 Problem Details, across all 6 server adapters.** Every `validate()`/`withValidation()`
  (`express`/`fastify`/`koa`/`hapi`/`node`) and `ValiValidPipe` (`nest`) gained an opt-in
  `problemDetails?: boolean | { type?, title?, detail? }` option. When set, a 400 response body
  becomes `{ type, title, status, detail, errors }` (RFC 7807's standard envelope, `errors` riding
  along as an explicitly-allowed extension member) instead of the plain `{ errors }` shape, and —
  on the 5 adapters that control the response directly — `Content-Type: application/problem+json`
  is set too. NestJS is the one exception: `ValiValidPipe` can still wrap the thrown exception's
  BODY in the envelope, but can't also set the response header from inside a `PipeTransform` alone
  (Nest's default exception handling always serializes as `application/json`; changing that needs
  a custom `ExceptionFilter`, outside what a pipe can reach into) — documented inline. Shared via a
  new `toProblemDetails()`/`PROBLEM_DETAILS_CONTENT_TYPE` helper in `server/core.ts`. Found via the
  `Vali-Validation` C# project survey (its ASP.NET Core middleware already does this).

## [4.6.0] — 2026-10-23

### Added
- **Severity levels.** `.refine(fn, msg, { severity: 'warning' | 'info' })` and
  `.superRefine(fn)`'s `ctx.addIssue({ ..., severity: 'warning' | 'info' })` report an issue
  without blocking the parse — `severity` omitted (every pre-existing call site) still means
  `'error'` and behaves exactly as before. `safeParse()`/`safeParseAsync()`'s success result
  gains an optional `warnings` field (present only when there's at least one); `ValiValidError`
  gains a `.warnings` getter alongside its existing `.issues`. Modeled on FluentValidation-style
  `.WithSeverity()` — e.g. "password too short" (error, blocks) vs "password is weak, no
  uppercase" (warning, doesn't). Touches `union()`'s member-matching, `.catch()`'s
  fallback-trigger decision, and `codec()`'s reverse direction too, via the shared
  `hasBlockingIssues()` choke point — a warning-only union member now correctly matches, and
  `.catch()` doesn't substitute its fallback for a warning-only failure.
- **RuleSets.** `.refine(fn, msg, { ruleSet: 'step1' })` / `.superRefine(fn, { ruleSet: 'step1' })`
  tags a check; `ParseOptions.ruleSets: ['step1']` restricts a parse call to only the checks
  tagged with one of the given sets — an UNTAGGED check always runs regardless (deliberately
  simpler than FluentValidation's implicit-"default"-ruleset convention, which requires
  remembering to include `'default'` or untagged rules silently stop running). Lets one field's
  own rule chain carry a DIFFERENT active subset per wizard step/request without maintaining
  separate schema instances for each step. Does not replace `.pick()`/`.omit()`/`.partial()` —
  those already cover skipping whole FIELDS of an object; `ruleSets` is for selecting a subset of
  ONE field's own checks.

## [4.5.1] — 2026-10-23

### Fixed
- `package.json`'s `exports` map put `"types"` as a sibling of `"import"`/`"require"` instead of
  nested inside each — under `moduleResolution: "node16"/"nodenext"`, this made a CJS consumer's
  type checker still resolve the **ESM** `.d.mts` declarations (since `"types"` was listed first
  and matched unconditionally), and under the classic `"node"` resolution (NestJS CLI's own
  default), subpath types (`vali-valid/server/nest`, `/queryparams`, etc.) failed to resolve at
  all. Runtime `require()`/`import` were unaffected — types only. Every entry (`.`, `/form`,
  `/compat`, `/queryparams`, every `/server/*`) now nests `"types"` inside its own `"import"`/
  `"require"` branch, the officially recommended dual-package pattern. Found building a real
  NestJS backend sandbox against a clean npm-style install (`file:`/tarball dependency, not a
  dev-checkout symlink) — a dev-checkout's `node_modules` hides this because TS falls back to the
  checkout's own `src/` via path mapping.
- `vali-valid/server/nest`'s `ValiValidPipe` JSDoc incorrectly claimed `@Headers()` reports
  `metadata.type: 'custom'` and implied `@Headers(new ValiValidPipe(HeadersSchema, 'headers'))`
  works. It does not: Nest's built-in `@Headers()` is built on `createRouteParamDecorator`, which
  never runs pipes at all — a `PipeTransform` passed to it is silently treated as `@Headers()`'s
  own `property?: string` argument instead, crashing at request time
  (`data.toLowerCase is not a function`) the first time Nest tries to use it as a header name.
  Added `ValidatedHeaders` — a `createParamDecorator()`-based replacement that IS pipe-aware — and
  corrected the JSDoc to document the real limitation and point at it. Found building the same
  NestJS sandbox above; confirmed against a real running server (curl), not just unit tests.

## [4.5.0] — 2026-10-23

### Added
- `Schema.switchOn(field).case(value, then).case(value2, then2).default(fallback)` — fluent
  N-way switch/case over a sibling discriminator field, modeled on the `SwitchOn`/`Case` pattern
  from a sibling FluentValidation-style C# library. `.when()` already covers a single binary
  branch (`is`/`then`/`otherwise`); expressing a 3rd+ branch with it meant manually nesting
  `.when()` inside `otherwise`. `.switchOn()` reads naturally instead: each `.case()` is tried in
  declared order (first `===` match wins, no fallthrough), `.default()` runs when none match
  (falls back to the base schema itself if `.default()` is never called). Built on the same
  `ctx.parent` mechanism `.when()` uses — `_isWhen`/`_dependsOn` both report a `.switchOn()` field
  the same way they already do for `.when()`, so `FormController.watchersOf()` and every adapter's
  `needsGroupOwnership()`-style check pick it up with no adapter-side changes needed.
- `string().uuid(7)` — UUID v7 support (previously 1/3/4/5 only).
- `string().uuid('any')` — accepts any RFC-4122 UUID version (1/3/4/5/7) instead of pinning to
  one. The no-argument default stays v4-only, unchanged, for backward compatibility with every
  existing `.uuid()` call site.

## [4.4.0] — 2026-10-22

### Added
- `Schema.superRefine(fn, { watches })` — declares which sibling field(s) a hand-rolled
  cross-field check reads via `ctx.parent`, the same way `.when()` already declares its watched
  field(s). Feeds the new `Schema._dependsOn` getter (base class, aggregates `.when()`'s `fields`
  plus every `watches` array on the schema's own checks), which `vali-valid/form`'s
  `FormController.watchersOf()` now reads instead of only detecting `.when()` — previously a
  `.superRefine()`-based cross-field check (e.g. a hand-rolled "confirm password") was invisible
  to `watchersOf()` and never got revalidated when its sibling changed, unlike an equivalent
  `.when()` field. No existing `.superRefine()` call site needs to change — `watches` is optional
  and additive.
- `FormController.fieldMeta(field)` — returns whatever was passed to that field's `.meta({...})`
  call (e.g. `label`/`placeholder`/`widget`/`order`), so a form adapter can auto-render a field's
  label/widget without reaching into the schema's internal `shape`/`_metaInfo` directly. `.meta()`
  itself already existed; this just gives adapters an official, documented way to read it back per
  field instead of reinventing the same private-ish access.
- `FormController.validateArrayItem(field, value, options?)` /
  `.validateArrayItemAsync(field, value, options?)` — validates one array element against its
  item schema in isolation (e.g. instant feedback on an "add tag" input before it's committed),
  without re-running the whole array's own checks (`.min()`/`.max()`/`.arrayUnique()`/etc.), which
  only make sense once the item is actually in the array. Throws a clear error if `field` isn't a
  `vv.array()` field.

## [4.3.2] — 2026-10-22

### Added
- `Schema._isWhen` — public getter, `true` only for a `.when()`-wrapped schema. `WhenSchema`
  itself has no exported runtime identity (the real class is anonymous inside
  `createWhenSchema()`'s closure, `modifiers/when.ts`), so `instanceof` has never been possible
  against it — every framework adapter needing to detect "does this field need whole-object
  context to validate" had to hand-roll fragile duck-typing (checking for `.fields`/
  `.config.is`/`.config.then`) against that internal shape. Found doing exactly that in
  `vali-valid-angular`'s `toFormGroup()`. Same intentional-underscore convention as `_hasAsync`.

## [4.3.1] — 2026-10-22

### Fixed
- `.refine()`/`.superRefine()`/`.when()`'s `is` predicate/`.default()`'s factory/`.preprocess()`'s
  `fn` could silently fail to be detected as async under a build tool that downlevels
  `async`/`await` for an older compile target (confirmed with Angular's esbuild-based builder) —
  the old heuristic (`fn.constructor.name === 'AsyncFunction'`) only works on a native, untouched
  async function; a downleveled one loses that tag even though it still returns a real `Promise`
  at runtime, so `_hasAsyncFlag` silently stayed `false`. Found validating `vali-valid-angular`
  against a real Angular app — that field's async check never ran, with no error, until the
  mismatch surfaced deep inside the sync parse path as an opaque internal throw. New
  `isAsyncFunction()` (`core/types.ts`) keeps the fast tag check as the primary signal and falls
  back to detecting the `__async`/`__awaiter`/`_asyncToGenerator` helper-call signatures esbuild/
  TypeScript/Babel leave behind in a downleveled function's source — reproduced and verified
  against real esbuild output (`--target=es2015`), not hand-invented.

## [4.3.0] — 2026-10-21

### Added
- `vali-valid/form`'s `FormController.validateField()`/`.validateFieldAsync()`/`.validateAll()`/
  `.validateAllAsync()` all gained an optional trailing `options?: ParseOptions` parameter,
  forwarded to the underlying `schema.safeParse()`/`safeParseAsync()` call — lets a framework
  adapter (React/Vue/Svelte/Angular) support per-instance `criteriaMode`/`locale` without
  bypassing `FormController`'s dependency-tracking (`watchersOf()`) convenience. Additive — every
  call site omitting the new parameter keeps its previous behavior unchanged.

## [4.2.0] — 2026-10-21

### Added
- `vv.symbol()` / `vv.void()` / `vv.never()` — rare primitives, paridad Zod. `symbol()`/`void()`
  are plain structural type checks (`typeof`/`undefined`); `never()` rejects every input,
  including `undefined`.
- `vv.functionSchema()` / `vv.instanceOf(Class)` / `vv.promise(innerSchema)` — more rare
  primitives. `functionSchema()` and `promise()` are deliberately structural-only (no
  `z.function()`-style `.args()`/`.returns()` wrapping, no resolved-value validation for
  promises) — documented scope cuts, not bugs; this library validates data, not call contracts
  or async resolution.
- `vv.codec(inputSchema, outputSchema, { decode, encode })` — bidirectional alternative to
  `.transform()`/`.pipe()`. The decode direction (`I -> O`) is exposed via the normal Schema
  interface (`.parse()`/`.safeParse()`/`.parseAsync()`/`.safeParseAsync()`); the reverse direction
  (`O -> I`) adds `.encode()`/`.safeEncode()`/`.encodeAsync()`/`.safeEncodeAsync()`. `.refine()`
  chained onto a codec applies to the decode direction's output type only.
- `vv.toJSONSchema(schema)` / `vv.toOpenAPI(schema)` — converts any schema to a JSON Schema
  Draft-07 document or an OpenAPI 3.0-style Schema Object. Check codes with a direct JSON Schema
  keyword (`minLength`, `email`, `pattern`, `numberRange`, `arrayUnique`, etc.) map 1:1; anything
  without one lands in an `x-vali-valid.checks` extension instead of a silently-wrong mapping.
  Types with no JSON representation (`bigint`, `date`, `map`, `symbol`, `function`, `promise`,
  `instanceOf`, `file`, `image`) get a best-effort fragment flagged via
  `x-vali-valid.representable: false`. `lazy()` has no `$ref`/`$defs` support — a genuinely
  self-referential schema throws a clear error instead of stack-overflowing.

### Fixed
- `StringSchema.pattern()` now stores the regex's `source`/`flags` as check params — previously
  discarded, now needed (and used) by `toJSONSchema()`'s `pattern` keyword mapping.

## [4.1.0] — 2026-10-20

### Added
- `vali-valid/queryparams` — `queryParams(shape, options?)` (F11 from the deferred-features
  roadmap): validates a raw query-string object (`URLSearchParams`-derived or a framework's
  `req.query`) with implicit string→type coercion for `number()`/`boolean()`/`date()` fields, no
  `vv.coerce.*` required. A value that doesn't look like the declared type fails with a dedicated
  `invalidQueryParam` issue naming the parameter and the expected type. `repeatedKeyStrategy`
  option (`'last'` default | `'first'` | `'all'`) controls how a scalar field fed the same query
  key twice resolves. `queryParamsFromSearchParams()` converts a real `URLSearchParams` into the
  shape `queryParams()` expects.
- `vali-valid/server` — six new subpaths (`/server/express`, `/server/fastify`, `/server/nest`,
  `/server/koa`, `/server/hapi`, `/server/node`) adding backend middleware/pipe adapters over the
  same schemas: `body`/`query`/`params`/`headers` validate independently (an unconfigured source
  is never read and never appears in the error response), all six sharing the same
  `{ errors: { <source>: { <field>: [...] } } }` shape (`ValiValidError.flatten()`'s output, keyed
  by source). Express/Fastify/Koa/Hapi/raw-Node adapters have zero runtime dependencies; the Nest
  adapter is the one exception, with `@nestjs/common` as an optional peerDependency. The raw Node
  adapter also reads and JSON-parses the request body itself (no framework in front of it to do
  that), capped at 1,000,000 bytes by default via a configurable `maxBodyBytes` option.
- `FormController.validateFieldAsync()` / `.validateAllAsync()` — async counterparts of
  `validateField()`/`validateAll()` for schemas with async rules (`.refine(async fn)`, async
  `.when()` predicates, etc.).
- `vali-valid/form`'s `createStaleGuard()` — suppresses a stale async validation result once a
  newer call on the same guard has superseded it (the classic "two fast keystrokes, the slower
  one resolves last" race in on-blur/on-change field validation).

### Fixed
- Dozens of async-correctness bugs surfaced by adversarial stress-testing across every modifier
  and container schema: `.catch()` not handling an async rejection or (separately) a synchronous
  throw from its inner schema; `.superRefine()`/`.refine()` silently dropping an async validator
  function; `.transform()`/`.pipe()`/`.preprocess()`/`.when()` silently skipping checks chained
  onto the wrapper itself; `record()`'s async key await running outside its own `try/finally`;
  `lazy()` clobbering a wrapper-level async flag; `object()`'s `pick()`/`omit()`/`extend()`/
  `merge()`/`partial()` derivation losing the `_hasAsync` flag; `boolean()`/`bigint()`/`date()`
  missing the async-check branch entirely; `default()`'s async factory handing a raw unresolved
  `Promise` to the inner schema instead of awaiting it first.
- `vali-valid/compat`'s `ValiValid.validateSync()` silently dropped a required field from its
  per-field error map when that field was entirely absent from the input object (not just empty)
  — it now reports it correctly.
- `vali-valid/queryparams`'s leaf-type detection (deciding whether to coerce a field toward
  `number`/`boolean`/`Date`) used `instanceof`, which silently stopped working whenever
  `queryParams()` and `number()`/`boolean()`/`date()` were imported from two different published
  subpath bundles (`vali-valid/queryparams` vs. the main `vali-valid` entry) — each tsup entry
  bundles its own private copy of every schema class, so `instanceof` never matched across that
  boundary. Switched to a constructor-name check, which survives it.
- `vali-valid/server/node`'s query-string parsing used the deprecated `node:url` `parse()`
  (Node's `DEP0169`); replaced with the global `URL` class.

## [4.0.0] — 2026-10-16

### Added
- Schema-first API: `schema.parse()`, `.safeParse()`, `.parseAsync()`, `.safeParseAsync()`, replacing the v3 config-driven engine
- Static type extraction: `vv.infer<T>`, `vv.input<T>`, `vv.output<T>`
- ~60 built-in validation predicates shared across every schema class (string, number, date, array, etc.) — `RuleBuilder` from v3 is removed; use schema methods directly (e.g. `string().minLength(3)`)
- Composition primitives: `object`, `array`, `union`, `discriminatedUnion`, `intersection`, `lazy`, plus `tuple`, `record`, `set`, `map`
- `.when()` conditional validation chained onto any schema
- `criteriaMode` (`'all'` | `'firstError'`) — collect every validation error in one pass instead of stopping at the first, a key differentiator vs. Zod's fail-fast default
- i18n rewrite: named-parameter message templates (en/es/pt/fr/de), `addLocale()`, `extendLocale()`, `detectLocale()`, and SSR-safe locale override at parse time
- New subpaths: `vali-valid/form` (`FormController`, framework-agnostic form state/validation binding) and `vali-valid/compat` (drop-in shim for v3 consumers migrating incrementally)
- Quality infrastructure for this release: a coverage gate (≥90% via `vitest --coverage`), a bundle-size gate (`size-limit`) per entry point, and a throughput benchmark vs. Zod/Valibot (`npm run bench`)
- `vv.file()`/`vv.image()` schemas for validating uploaded files — `.maxSize()`, `.minSize()`, `.mimeType()` (sync) plus, on `vv.image()`, `.minDimensions()`, `.maxDimensions()`, `.dimensions()`, `.aspectRatio()` (async) — with **zero runtime dependencies**, via binary header parsers for 6 image formats: PNG, JPEG, GIF, WEBP (VP8/VP8L/VP8X), BMP, SVG
- `ObjectSchema.dateAfterField()` / `.dateBeforeField()` for cross-field date comparisons (e.g. `eventEnd` after `eventStart`) without a custom `.superRefine()`
- Zod-familiar aliases: `.min()`/`.max()`/`.length()` on `string()`, `.min()`/`.max()` on `number()`, `.min()`/`.max()`/`.length()` on `array()` — thin delegations to the canonical `minLength`/`maxLength`/`exactLength`/`greaterThanOrEqual`/`lessThanOrEqual` methods, no behavior difference

### Fixed
- `postalCode()` no longer silently passes for country codes absent from its pattern map — unmapped codes now fail validation instead of defaulting to valid

### Changed
- Complete schema-first rewrite of the validation engine (see `MIGRATION.md` for the full upgrade path)

### Removed
- **Breaking:** the entire v3 engine — `ValiValid`, `RuleBuilder`, `Validators` — has been removed from the main entry (a narrow subset survives under `vali-valid/compat` for incremental migration). See `MIGRATION.md` to migrate from v3's array-config/`rule()` builder API to v4 schemas.

## [3.1.0] — 2026-03-24

### Added
- Subpath exports: `vali-valid/react`, `vali-valid/vue`, `vali-valid/svelte`, `vali-valid/core`
- ESM + CJS dual build via tsup (previously CJS-only via tsc)
- Vue 3 adapter (`useValiValid` composable) with 75 tests
- Svelte 4 adapter (`createValiValid` with stores) with 92 tests
- `peerDependencies` optional for React, Vue, Svelte
- i18n: Portuguese (pt), French (fr), German (de) added to existing en/es
- `ValidationConfigOr` added to `ValidationsConfig` union (type safety fix)
- `validateOnMount`, `asyncTimeout`, `criteriaMode` options in React hook
- `trigger()`, `clearErrors()` methods in React hook

### Changed
- Build system migrated from `tsc` to `tsup` (dual ESM+CJS output)
- `as any` casts eliminated from core engine, React hook, Vue adapter, Svelte adapter (0 remaining)
- Type safety improved from 72% → 95%+
- 897 tests (up from 730)

### Fixed
- `SYNTHETIC_*` case labels no longer require `as any` cast
- `ValidationConfigOr` now correctly included in `ValidationsConfig` union

## [2.1.2] — 2025 (previous)

### Added
- Major refactor with 63 validators
- React hook (`useValiValid`)
- i18n support (en, es)
- Cross-framework engine foundation

### Changed
- Core engine rewritten for extensibility across frameworks

## [1.0.0] — initial

### Added
- Initial release of ValiValid TypeScript form validation library
- Basic form field validation
- React integration
