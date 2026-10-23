# Referencia de API — Collections

Cubre `vv.object()`, `vv.array()`, `vv.tuple()`, `vv.record()`, `vv.set()`, `vv.map()`.

## Object

```ts
vv.object<S extends Shape>(shape: S): ObjectSchema<S>
// Shape = Record<string, Schema<unknown, any>>
```

Por defecto (modo `'strip'`), las claves no presentes en `shape` se descartan silenciosamente
del output.

| Método | Firma | Descripción |
|---|---|---|
| `.strict()` | `(): this` | Rechaza el input si tiene alguna clave no presente en `shape` (un issue `unrecognizedKeys`), en vez de descartarla. |
| `.passthrough()` | `(): this` | Mantiene las claves desconocidas en el output tal cual, sin validar (`__proto__`/`constructor`/`prototype` siempre se descartan por seguridad sin importar el modo). |
| `.catchall(schema)` | `(schema: AnySchema): this` | Valida el valor de cada clave desconocida contra `schema` en vez de descartarla/pasarla tal cual. |
| `.pick(keys)` | `<K extends keyof S>(keys: K[]): ObjectSchema<Pick<S, K>>` | Esquema nuevo que mantiene solo `keys` — los demás campos quedan totalmente ausentes, no solo sin validar. |
| `.omit(keys)` | `<K extends keyof S>(keys: K[]): ObjectSchema<Omit<S, K>>` | Esquema nuevo con `keys` removidas — el inverso de `.pick()`. |
| `.extend(extension)` | `<E extends Shape>(extension: E): ObjectSchema<S & E>` | Esquema nuevo con los campos de `extension` agregados; en colisión, gana `extension`. |
| `.merge(other)` | `<O extends Shape>(other: ObjectSchema<O>): ObjectSchema<S & O>` | Esquema nuevo que une ambas shapes; en colisión, gana `other`. |
| `.partial()` | `(): ObjectSchema<{ [K in keyof S]: Optional<S[K]> }>` | Esquema nuevo con cada campo de primer nivel envuelto en `.optional()`. No recurre en objetos anidados. |
| `.deepPartial()` | `(): ObjectSchema<any>` | Como `.partial()`, pero recursivo: cualquier campo que sea en sí mismo un `ObjectSchema` se recorre. Campos array/union/etc. que contienen objetos NO se recorren — solo campos `ObjectSchema` directos. |
| `.dateAfterField(field, refField, msg?)` | `<K, R extends keyof S>(field: K, refField: R, msg?: string): this` | Falla a menos que `data[field]` sea un `Date` estrictamente posterior a `data[refField]`. Se salta silenciosamente (no es una falsa falla) si alguno de los dos no es realmente un `Date` al momento del parse (ej. era `optional()` y se omitió). |
| `.dateBeforeField(field, refField, msg?)` | misma forma | Como `.dateAfterField()`, predicado invertido. |

`.pick()`/`.omit()`/`.extend()`/`.merge()`/`.partial()`/`.deepPartial()` preservan todos los
checks propios del esquema original (`.refine()`/`.superRefine()`), el modo de claves
desconocidas, y el esquema `.catchall()` sobre la nueva instancia — ninguno resetea
silenciosamente a defaults.

```ts
const Address = vv.object({ city: vv.string(), zip: vv.string() });
const User = vv.object({ id: vv.number(), address: Address }).strict();

const PublicUser = User.pick(['id']);
const UserWithEmail = User.extend({ email: vv.string().email() });
```

## Array

```ts
vv.array<T extends AnySchema>(item: T): ArraySchema<T>
// equivalente: someSchema.array()
```

| Método | Firma | Descripción |
|---|---|---|
| `.arrayMinLength(n, msg?)` | `(n: number, msg?: string): this` | Falla si `length < n` (inclusivo). |
| `.arrayMaxLength(n, msg?)` | `(n: number, msg?: string): this` | Falla si `length > n` (inclusivo). |
| `.arrayExactLength(n, msg?)` | `(n: number, msg?: string): this` | Falla a menos que `length === n`. |
| `.arrayUnique(msg?)` | `(msg?: string): this` | Falla si dos elementos producen la misma clave `JSON.stringify(...)` (no es un deep-equal verdadero). |
| `.arrayContains(needle, msg?)` | `(needle: unknown, msg?: string): this` | Falla a menos que `array.includes(needle)` (SameValueZero — igualdad por referencia para objetos). |
| `.min(n, msg?)` | *alias* | Delega a `.arrayMinLength(n, msg)`. |
| `.max(n, msg?)` | *alias* | Delega a `.arrayMaxLength(n, msg)`. |
| `.length(n, msg?)` | *alias* | Delega a `.arrayExactLength(n, msg)`. |

```ts
vv.array(vv.string()).arrayMinLength(1).arrayUnique();
```

Los ítems se validan en orden; bajo `.parseAsync()`/`.safeParseAsync()`, los checks async de
ítem corren secuencialmente (no en paralelo) para que los paths de error se mantengan correctos
en cualquier profundidad de anidamiento.

## Tuple

```ts
vv.tuple<Items extends readonly AnySchema[]>(items: Items, rest?: AnySchema): TupleSchema<Items>
```

Un array de longitud fija donde cada posición tiene su propio esquema. Pasá `rest` para
permitir elementos extra al final, validados contra `rest` en vez de causar un mismatch de
longitud:

```ts
const Point = vv.tuple([vv.number(), vv.number()]); // exactamente [x, y]
const Row = vv.tuple([vv.string()], vv.number());    // [string, ...number[]]
```

## Record

```ts
vv.record<K extends Schema<string, any>, V extends AnySchema>(keySchema: K, valueSchema: V): RecordSchema<K, V>
```

Valida un objeto plano cuyas claves matchean `keySchema` y cuyos valores matchean
`valueSchema` — tipo de output `Record<string, V['_output']>`:

```ts
vv.record(vv.string(), vv.number()); // { [key: string]: number }
```

## Set

```ts
vv.set<T extends AnySchema>(item: T): SetSchema<T>
```

Valida una instancia `Set` real, chequeando cada elemento contra `item` — tipo de output
`Set<T['_output']>`.

## Map

```ts
vv.map<K extends AnySchema, V extends AnySchema>(keySchema: K, valueSchema: V): MapSchema<K, V>
```

Valida una instancia `Map` real, chequeando cada par clave/valor — tipo de output
`Map<K['_output'], V['_output']>`.

## Hacia dónde seguir

- [Composition](./composition.md) — union/discriminatedUnion/intersection/lazy/`.when()`/
  `.switchOn()`.
- [Modifiers](./modifiers.md) — `.optional()`, `.refine()`, y el resto de la cadena base
  `Schema`.
