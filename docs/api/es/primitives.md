# Referencia de API — Primitivas

Cubre `vv.string()`, `vv.number()`, `vv.boolean()`, `vv.date()`, `vv.bigint()`,
`vv.literal()`, `vv.enum()`, `vv.nativeEnum()`, y `vv.symbol()`/`vv.void()`/`vv.never()`/
`vv.functionSchema()`/`vv.instanceOf()`/`vv.promise()`. Todos los métodos de cadena de abajo
devuelven `this` (la misma instancia — ver [Conceptos centrales](../../guides/es/core-concepts.md)
sobre por qué eso importa) salvo que se indique lo contrario.

## String

```ts
vv.string(): StringSchema
```

Los mutadores corren primero y alimentan su resultado a cada check — `.trim().minLength(3)`
mide el string ya trimeado.

| Método | Firma | Descripción |
|---|---|---|
| `.trim()` | `(): this` | Trimea el string antes de que corra cualquier check. |
| `.toLowerCase()` | `(): this` | Minusculiza antes de que corra cualquier check. |
| `.toUpperCase()` | `(): this` | Mayusculiza antes de que corra cualquier check. |
| `.required(msg?)` | `(msg?: string): this` | Falla con un string vacío. |
| `.minLength(min, msg?)` | `(min: number, msg?: string): this` | Falla a menos que `length >= min`. |
| `.maxLength(max, msg?)` | `(max: number, msg?: string): this` | Falla a menos que `length <= max`. |
| `.exactLength(n, msg?)` | `(n: number, msg?: string): this` | Falla a menos que `length === n`. |
| `.email(msg?)` | `(msg?: string): this` | Falla a menos que parezca una dirección de email. |
| `.url(msg?)` | `(msg?: string): this` | Falla a menos que sea una URL válida. |
| `.alpha(msg?)` | `(msg?: string): this` | Solo letras. |
| `.alphaNumeric(msg?)` | `(msg?: string): this` | Solo letras y dígitos. |
| `.alphaDash(msg?)` | `(msg?: string): this` | Solo letras, dígitos, `-`, `_`. |
| `.lowerCase(msg?)` | `(msg?: string): this` | Ya completamente en minúsculas. |
| `.upperCase(msg?)` | `(msg?: string): this` | Ya completamente en mayúsculas. |
| `.noWhitespace(msg?)` | `(msg?: string): this` | Sin caracteres de espacio en blanco. |
| `.notEmpty(msg?)` | `(msg?: string): this` | No es un string vacío/solo espacios. |
| `.contains(needle, msg?)` | `(needle: string, msg?: string): this` | Contiene `needle`. |
| `.startsWith(prefix, msg?)` | `(prefix: string, msg?: string): this` | Empieza con `prefix`. |
| `.endsWith(suffix, msg?)` | `(suffix: string, msg?: string): this` | Termina con `suffix`. |
| `.slug(msg?)` | `(msg?: string): this` | Formato de slug de URL válido. |
| `.passwordStrength(msg?)` | `(msg?: string): this` | Cumple una barra base de fortaleza de contraseña. |
| `.hexColor(msg?)` | `(msg?: string): this` | Color hex `#rgb`/`#rrggbb` válido. |
| `.ipv4(msg?)` | `(msg?: string): this` | Dirección IPv4 válida. |
| `.ipv6(msg?)` | `(msg?: string): this` | Dirección IPv6 válida. |
| `.uuid(version?, msg?)` | `(version?: 1 \| 3 \| 4 \| 5 \| 7 \| 'any', msg?: string): this` | UUID válido, opcionalmente fijado a una versión específica (default: cualquiera). |
| `.macAddress(msg?)` | `(msg?: string): this` | Dirección MAC válida. |
| `.json(msg?)` | `(msg?: string): this` | Parsea como JSON válido. |
| `.phone(msg?)` | `(msg?: string): this` | Parece un número de teléfono. |
| `.creditCard(msg?)` | `(msg?: string): this` | Pasa un checksum de tarjeta de crédito. |
| `.iban(msg?)` | `(msg?: string): this` | IBAN válido. |
| `.postalCode(country, msg?)` | `(country: string, msg?: string): this` | Parece un código postal de `country`. |
| `.pattern(regex, msg?)` | `(regex: RegExp, msg?: string): this` | Matchea un regex custom. |
| `.base64(msg?)` | `(msg?: string): this` | Base64 válido. |
| `.dataURI(msg?)` | `(msg?: string): this` | URI `data:` válida. |
| `.mimeType(allowed, msg?)` | `(allowed: string[], msg?: string): this` | Matchea uno de `allowed` (entradas terminadas en `/*` matchean por prefijo). |
| `.jwt(msg?)` | `(msg?: string): this` | JWT estructuralmente válido (3 segmentos base64url). |
| `.digitsOnly(msg?)` | `(msg?: string): this` | Solo dígitos. |
| `.semVer(msg?)` | `(msg?: string): this` | String de versión semántica válida. |
| `.noHTML(msg?)` | `(msg?: string): this` | No contiene tags HTML. |
| `.min(n, msg?)` | *alias* | Delega a `.minLength(n, msg)` — por familiaridad con Zod. |
| `.max(n, msg?)` | *alias* | Delega a `.maxLength(n, msg)`. |
| `.length(n, msg?)` | *alias* | Delega a `.exactLength(n, msg)`. |

```ts
vv.string().trim().minLength(3).email();
vv.string().uuid().safeParse('not-a-uuid'); // { success: false, ... }
```

## Number

```ts
vv.number(): NumberSchema
```

`NaN` siempre se rechaza en la etapa de chequeo de tipo — nunca llega a ningún check encadenado.

| Método | Firma | Descripción |
|---|---|---|
| `.int(msg?)` | `(msg?: string): this` | Falla a menos que el valor sea un entero. |
| `.positive(msg?)` | `(msg?: string): this` | Falla a menos que `value > 0` (cero no es positivo). |
| `.negative(msg?)` | `(msg?: string): this` | Falla a menos que `value < 0` (cero no es negativo). |
| `.multipleOf(n, msg?)` | `(n: number, msg?: string): this` | Falla a menos que `value` sea múltiplo de `n`. |
| `.numberRange(min, max, msg?)` | `(min: number, max: number, msg?: string): this` | Falla a menos que `min <= value <= max`. |
| `.greaterThan(n, msg?)` | `(n: number, msg?: string): this` | `value > n` (exclusivo). |
| `.lessThan(n, msg?)` | `(n: number, msg?: string): this` | `value < n` (exclusivo). |
| `.greaterThanOrEqual(n, msg?)` | `(n: number, msg?: string): this` | `value >= n` (inclusivo). |
| `.lessThanOrEqual(n, msg?)` | `(n: number, msg?: string): this` | `value <= n` (inclusivo). |
| `.precision(n, msg?)` | `(n: number, msg?: string): this` | A lo sumo `n` decimales. |
| `.finite(msg?)` | `(msg?: string): this` | Rechaza `Infinity`/`-Infinity`. |
| `.port(msg?)` | `(msg?: string): this` | Número de puerto TCP/UDP válido (0–65535). |
| `.min(n, msg?)` | *alias* | Delega a `.greaterThanOrEqual(n, msg)` — igual a `z.number().min()`. |
| `.max(n, msg?)` | *alias* | Delega a `.lessThanOrEqual(n, msg)`. |

```ts
vv.number().int().positive().lessThanOrEqual(100);
```

## Boolean

```ts
vv.boolean(): BooleanSchema
```

Sin coerción — solo pasan `true`/`false` literales. (Para coerción string→boolean, ver
[`vv.coerce.boolean()`](./composition.md#coerce) o `queryParams()` para query strings.) Sin
métodos de cadena adicionales más allá de los de la base `Schema` (`.refine()`, `.optional()`,
...).

## Date

```ts
vv.date(): DateSchema
```

Ver [Fechas y zonas horarias](../../guides/es/dates-and-timezones.md) para la guía completa y el
orden de resolución. Resumen de métodos de cadena:

| Método | Firma |
|---|---|
| `.minDate(min, msg?)` | `(min: Date, msg?: string): this` |
| `.maxDate(max, msg?)` | `(max: Date, msg?: string): this` |
| `.futureDate(msg?)` | `(msg?: string): this` |
| `.pastDate(msg?)` | `(msg?: string): this` |
| `.dateAfter(ref, msg?)` | `(ref: Date, msg?: string): this` |
| `.dateBefore(ref, msg?)` | `(ref: Date, msg?: string): this` |
| `.minAge(years, msg?, options?)` | `(years: number, msg?: string, options?: { timezone?: string }): this` |
| `.maxAge(years, msg?, options?)` | misma forma |
| `.dateBetween(from, to, msg?)` | `(from: Date, to: Date, msg?: string): this` |
| `.isWeekday(msg?, options?)` | `(msg?: string, options?: { timezone?: string }): this` |
| `.isWeekend(msg?, options?)` | misma forma |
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

Sin coerción desde `number`/`string` — solo pasa un `bigint` literal real (ej. `5n`). Sin
métodos de cadena adicionales más allá de los de la base `Schema`.

## Literal

```ts
vv.literal<T extends string | number | boolean>(value: T): LiteralSchema<T>
```

Válido solo para un único valor exacto, comparado con `===`:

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

Valida contra un `enum` real de TypeScript:

```ts
enum Status { Active = 'active', Inactive = 'inactive' }
const StatusSchema = vv.nativeEnum(Status);
```

## Primitivas raras

Chequeos estructurales solamente — paridad con las primitivas raras propias de Zod,
deliberadamente sin validación en tiempo de llamada más allá de `typeof`/`instanceof`:

| Factory | Chequea | Ejemplo |
|---|---|---|
| `vv.symbol()` | `typeof value === 'symbol'` | `vv.symbol().safeParse(Symbol('x'))` |
| `vv.void()` | `value === undefined` (rechaza cualquier otra cosa) | `vv.void().safeParse(undefined)` |
| `vv.never()` | siempre falla | checks de exhaustividad, markers de "este campo no debe existir" |
| `vv.functionSchema()` | solo `typeof value === 'function'` — sin `.args()`/`.returns()` | `vv.functionSchema().safeParse(() => {})` |
| `vv.instanceOf(Class)` | `value instanceof Class` (las subclases pasan) | `vv.instanceOf(Map).safeParse(new Map())` |
| `vv.promise(innerSchema)` | solo `value instanceof Promise` — el valor resuelto NO se valida; `innerSchema` existe solo para `vv.infer<>` | `vv.promise(vv.string())` |

## Hacia dónde seguir

- [Collections](./collections.md) — object/array/tuple/record/set/map.
- [Modifiers](./modifiers.md) — `.optional()`, `.refine()`, `.transform()`, y el resto de la
  cadena base `Schema` compartida por cada primitiva de arriba.
