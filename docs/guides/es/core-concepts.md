# Conceptos centrales

## Encadenar muta el builder, no una copia — hay que saberlo antes de ramificar

A diferencia de otras librerías de esquemas, llamar a un método de check (`.minLength()`,
`.email()`, `.int()`, ...) **muta la misma instancia del esquema** y devuelve `this` — no clona
un esquema nuevo por debajo. En una cadena lineal esto es invisible:

```ts
const schema = vv.string().minLength(3).email();
// una sola instancia de StringSchema, con dos checks apilados sobre ella
```

El problema aparece si guardás un paso intermedio y ramificás desde ahí:

```ts
const base = vv.string().minLength(3);
const a = base.email();        // muta `base` en el lugar, agrega el check de email
const b = base.url();          // TAMBIÉN muta la misma instancia — `a`, `b` y `base` son el
                                // mismo objeto, ahora con minLength + email + url aplicados
```

Si necesitás dos variantes independientes de un esquema, arrancá desde una llamada fresca a la
factory para cada rama, o aislá las variantes detrás de una función que construya un esquema
nuevo cada vez:

```ts
const makeBase = () => vv.string().minLength(3);
const a = makeBase().email();
const b = makeBase().url();
```

**Los modificadores wrapper son la excepción** — `.optional()`, `.nullable()`, `.nullish()`,
`.default()`, `.catch()`, `.transform()`, `.pipe()`, `.array()`, `.or()`, `.and()`, `.when()` y
`.switchOn()` devuelven cada uno un esquema wrapper **nuevo** que guarda una referencia al
esquema sobre el que los llamaste, en vez de mutarlo:

```ts
const email = vv.string().email();
const optionalEmail = email.optional(); // un OptionalSchema nuevo que envuelve a `email`
email.minLength(5); // sigue mutando la MISMA instancia `email` que envuelve optionalEmail —
                     // optionalEmail ahora también requiere minLength(5), porque guarda una
                     // referencia, no una foto congelada
```

La regla práctica: terminá de agregar checks a un esquema (o construilo en una sola expresión)
antes de envolverlo o ramificar desde él.

## `parse()` lanza, `safeParse()` nunca

```ts
schema.parse(input);       // devuelve Output, o lanza ValiValidError
schema.safeParse(input);   // devuelve { success: true, data } | { success: false, error }
```

Ambos tienen contrapartes async (`parseAsync`/`safeParseAsync`), obligatorias para cualquier
esquema con una regla async. Ver [Inicio rápido](./quickstart.md#parse-vs-safeparse) para la
comparación completa.

## `Issue` y `ValiValidError`

Cada falla de validación se representa como un `Issue`:

```ts
interface Issue {
  path: (string | number)[]; // ej. ['address', 'zip'] o ['tags', 0]
  code: string;               // ej. 'too_small', 'invalid_type', 'email'
  message: string;            // string de display resuelto, consciente del idioma
  params?: Record<string, unknown>;
  unionErrors?: Issue[][];    // poblado solo para issues 'invalid_union'
  severity?: 'error' | 'warning' | 'info'; // omitido significa 'error'
}
```

`parse()`/`parseAsync()` lanzan un `ValiValidError` (una subclase real de `Error`, `.name ===
'ValiValidError'`) que lleva todos los `issues` acumulados. `safeParse()`/`safeParseAsync()`
cargan el mismo error como `.error` en un resultado `{ success: false }` en vez de lanzarlo.

`ValiValidError` tiene tres helpers de formateo:

- **`.flatten()`** → `Record<string, string[]>`, con clave por path serializado
  (`'address.zip'`, `'tags[0]'`) — la forma que la mayoría de las UIs de formulario renderizan
  directamente.
- **`.flattenWarnings()`** → la misma forma, pero solo para el subconjunto con severidad
  `'warning'`/`'info'` (ver [Severity](./severity.md)).
- **`.format()`** → un árbol anidado que refleja la forma del propio esquema, con los issues de
  cada nodo bajo una clave `_errors` — útil cuando necesitás recorrer estructura anidada de
  objeto/array en vez de un mapa plano.

```ts
const result = UserSchema.safeParse(badInput);
if (!result.success) {
  result.error.flatten();        // { email: ['Does not have email format.'] }
  result.error.format();         // { email: { _errors: ['Does not have email format.'] } }
}
```

## `criteriaMode`: recolectar cada error, o detenerse en el primero

Por defecto, los checks que fallan de cada campo se recolectan en una sola pasada — una
diferencia deliberada respecto al default fail-fast de Zod/Yup:

```ts
schema.safeParse(data, { criteriaMode: 'all' });        // default — cada error, cada campo
schema.safeParse(data, { criteriaMode: 'firstError' });  // se detiene en el primer check que
                                                            // falla por campo
```

`criteriaMode` es una de varias opciones de `ParseOptions`, el segundo argumento de
`safeParse()`/`safeParseAsync()` (y, vía la propia API del esquema, `parse()`/`parseAsync()` no
toman opciones — siempre corren completos). Las otras son `locale` (ver [i18n](./i18n.md)) y
`ruleSets` (ver [RuleSets](./rulesets.md)).

## Hacia dónde seguir

- [Severity](./severity.md) — warnings no bloqueantes que viajan junto a un parse exitoso.
- [RuleSets](./rulesets.md) — correr selectivamente un subconjunto de los checks de un campo.
- [Referencia de API: modifiers](../../api/es/modifiers.md) — la firma exacta de cada modificador
  wrapper.
