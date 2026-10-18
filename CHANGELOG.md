# Changelog

All notable changes to vali-valid are documented here.
Format: [Keep a Changelog](https://keepachangelog.com/en/1.0.0/)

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
