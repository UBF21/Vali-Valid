# Referencia de API — i18n y configuración

Singletons a nivel módulo y el registro de validadores custom. Ver [i18n](../../guides/es/i18n.md)
y [Fechas y zonas horarias](../../guides/es/dates-and-timezones.md) para las guías completas —
esta página es solo firmas.

## Locale

```ts
type Locale = 'en' | 'es' | 'pt' | 'fr' | 'de';

function setLocale(locale: Locale): void
function getLocale(): Locale // default: 'en'

function addLocale(code: string, overrides: Partial<Record<string, string | ((params?: Record<string, unknown>) => string)>>): void
function extendLocale(code: Locale | string, overrides: Partial<Record<string, string | ((params?: Record<string, unknown>) => string)>>): void
function detectLocale(code: string): string // ej. 'es-MX' -> 'es'; base no registrado -> 'en'
```

`setLocale()` muta estado compartido a nivel módulo — no es SSR-safe (ver la guía).
`addLocale()`/`extendLocale()` lanzan si `code` es `'__proto__'`/`'constructor'`/`'prototype'`.

Alternativa por llamada, SSR-safe — pasá `locale` como parte de `ParseOptions`:

```ts
schema.safeParse(data, { locale: 'fr' });
```

## Display name resolver

```ts
function setDisplayNameResolver(resolver: (field: string) => string): void
function getDisplayNameResolver(): (field: string) => string // default: identidad
```

Solo afecta checks que interpolan el nombre de un campo SIBLING en su propio texto de mensaje —
actualmente `ObjectSchema.dateAfterField()`/`.dateBeforeField()`. Nunca afecta el `path` de un
issue. Misma salvedad de SSR que `setLocale()`.

## Timezone

```ts
function setDefaultTimezone(tz: string | undefined): void
function getDefaultTimezone(): string | undefined
```

Default a nivel proceso para el `options.timezone` de cada check de fecha consciente del
calendario cuando se omite por llamada. `undefined` (el default) cae a la timezone local propia
del runtime JS. Ver [Fechas y zonas horarias](../../guides/es/dates-and-timezones.md) para el
orden de resolución completo.

## Registro de validadores custom

```ts
interface RuleEntry {
  fn?: (value: unknown, ...args: unknown[]) => boolean;
  asyncFn?: (value: unknown, ...args: unknown[]) => Promise<boolean>;
  group?: string; // solo informativo — no restringe el uso a un tipo de esquema
}

function registerValidator(name: string, entry: Omit<RuleEntry, 'asyncFn'> & { fn: NonNullable<RuleEntry['fn']> }): void
function registerValidatorAsync(name: string, entry: Omit<RuleEntry, 'fn'> & { asyncFn: NonNullable<RuleEntry['asyncFn']> }): void
```

Registra un validador invocable vía `.check(name, ...args)` en cualquier esquema (ver
[modifiers: `.check()`](./modifiers.md#checkname-args)). Sobrescribe cualquier entrada existente
con el mismo nombre, incluyendo built-ins — elegí nombres que no colisionen con los reservados
por la librería. Las reglas registradas vía `registerValidatorAsync()` hacen que cualquier
esquema que las `.check()`ee sea async-only.

```ts
registerValidator('employeeId', {
  fn: (value) => typeof value === 'string' && /^ACME-\d{5}$/.test(value),
  group: 'string',
});
vv.string().check('employeeId');
```

`.check()` no tiene un parámetro de mensaje dedicado — registrá un mensaje de locale para
`name` vía `addLocale()`/`extendLocale()` si querés algo distinto de la clave misma como mensaje
de falla.

## Helpers internos (no parte de la API pública)

Dos pequeños helpers respaldan el comportamiento de arriba pero no se exportan desde ningún
subpath público — se mencionan aquí solo para que su comportamiento quede documentado en algún
lado, no como algo que puedas `import`ear:

- **"¿Esto es bloqueante?"** — cada llamada a `safeParse()`/`safeParseAsync()` decide
  `success: true` vs. `false` vía una regla: al menos un issue con `severity` omitida o
  `'error'`. Ver [Severity](../../guides/es/severity.md).
- **Agrupamiento por path** — `ValiValidError.flatten()`/`.flattenWarnings()` y
  `FormController.flattenWarnings()` agrupan issues en `{ 'address.zip': [...] }` de la misma
  forma internamente; usá esos métodos públicos en vez de reimplementar el agrupamiento vos
  mismo.

## Hacia dónde seguir

- [Guía de i18n](../../guides/es/i18n.md) — recorrido completo con ejemplos.
- [Guía de fechas y zonas horarias](../../guides/es/dates-and-timezones.md) — el orden de
  resolución de timezone en contexto.
- [Modifiers](./modifiers.md) — el comportamiento completo de `.check()`.
