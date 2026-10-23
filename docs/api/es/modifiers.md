# Referencia de API — Modifiers

Cada esquema hereda esto de la clase base `Schema` — funciona igual sin importar si lo llamás
sobre un `StringSchema`, un `ObjectSchema`, o cualquier otro tipo de esquema. Ver
[Conceptos centrales](../../guides/es/core-concepts.md) sobre por qué la mayoría de estos
devuelven una instancia **wrapper** nueva (a diferencia de los checks incorporados con nombre,
que mutan `this` en el lugar).

## `.optional()` / `.nullable()` / `.nullish()`

```ts
schema.optional(): OptionalSchemaType<typeof schema> // undefined pasa tal cual, saltando los checks propios del esquema
schema.nullable(): NullableSchemaType<typeof schema>  // null pasa tal cual
schema.nullish(): NullishSchemaType<typeof schema>    // null Y undefined pasan tal cual
```

Cada uno envuelve `schema` en una instancia nueva; `schema` en sí no se ve afectado por
llamarlos.

```ts
vv.string().email().optional().safeParse(undefined); // { success: true, data: undefined }
```

## `.default(value)`

```ts
schema.default(value: Output | (() => Output)): DefaultSchemaType<typeof schema>
```

Sustituye `value` (o el resultado de llamarla, si es una función — invocada de nuevo por cada
parse, así un default mutable como `[]`/`{}` no se comparte entre llamadas) por un input
faltante/`undefined`, **antes** de que corran los checks propios de `schema` — a diferencia de
`.catch()`, el default sustituido SÍ se valida.

```ts
vv.array(vv.string()).default(() => []).safeParse(undefined); // { success: true, data: [] }
```

## `.catch(fallback)`

```ts
schema.catch(fallback: Output | (() => Output)): CatchSchemaType<typeof schema>
```

Si parsear `input` falla por CUALQUIER motivo, devuelve `fallback` (o el resultado de llamarla)
en vez de un error. A diferencia de `.default()`, el valor de fallback nunca pasa por el propio
`_parse()`/checks de `schema` — se sustituye después de un intento fallido, no se valida.
Cualquier `.refine()`/`.superRefine()`/`.check()` encadenado DESPUÉS de `.catch()` (sobre el
wrapper mismo) SÍ corre contra el valor final, fallback incluido.

```ts
vv.number().int().catch(0).safeParse('not a number'); // { success: true, data: 0 }
```

## `.refine(fn, msg?, options?)`

```ts
schema.refine(
  fn: (value: Output) => boolean | Promise<boolean>,
  msg?: string,
  options?: { severity?: 'error' | 'warning' | 'info'; ruleSet?: string | string[] },
): this
```

Agrega un check custom: `fn` devuelve `true` (válido) o `false` (inválido, reportado con `msg` o
el mensaje default de `refine`). `fn` puede ser `async` — detectado automáticamente, lo que
enruta el check por el camino async para que `.parse()`/`.safeParse()` rechacen correctamente de
antemano con "use parseAsync()" en vez de manejarlo mal silenciosamente.

`options.severity` (default `'error'`) controla si una falla bloquea el parse — ver
[Severity](../../guides/es/severity.md). `options.ruleSet` tagea el check para validación
selectiva basada en `ParseOptions.ruleSets` — ver [RuleSets](../../guides/es/rulesets.md).

```ts
vv.string().refine((pw) => /[A-Z]/.test(pw), 'Necesita una mayúscula', { severity: 'warning' });
```

## `.superRefine(fn, options?)`

```ts
schema.superRefine(
  fn: (value: Output, ctx: ParseContext) => void | Promise<void>,
  options?: { watches?: string[]; ruleSet?: string | string[] },
): this
```

Como `.refine()`, pero `fn` reporta issues él mismo vía `ctx.addIssue({ code, message?, params?,
path?, severity? })` en vez de devolver un boolean — así puede agregar múltiples issues, un
`path` custom, o variar el mensaje/severidad por falla. `fn` puede ser `async`, detectado igual
que `.refine()`.

`options.watches` declara qué campo(s) sibling lee este check vía `ctx.parent` — alimenta
`FormController.watchersOf()` para que un formulario sepa re-validar este campo cuando cambia
una dependencia declarada (ver
[Formularios y adaptadores de frontend](../../guides/es/forms-and-frontend-adapters.md)).
`options.ruleSet` es el mismo tag de RuleSets que el de `.refine()`.

```ts
vv.string().superRefine((value, ctx) => {
  if (value.length < 8) ctx.addIssue({ code: 'tooShort', message: 'Al menos 8 caracteres' });
  if (!/\d/.test(value)) ctx.addIssue({ code: 'noDigit', message: 'Necesita un dígito', severity: 'warning' });
}, { watches: ['password'] });
```

## `.check(name, ...args)`

```ts
schema.check(name: string, ...args: unknown[]): this
```

Invoca un validador previamente registrado vía `registerValidator()`/`registerValidatorAsync()`
(ver [i18n-and-config](./i18n-and-config.md)), por nombre. Los `args` se pasan a la función
registrada DESPUÉS del valor mismo (`entry.fn(value, ...args)`) — **no hay un parámetro de
mensaje separado**: `.check()` no acepta un mensaje de error custom como sí hace `.refine()`. El
mensaje reportado se resuelve vía el lookup normal de i18n, con clave `name` — registrá un
mensaje para esa clave vía `addLocale()`/`extendLocale()` si querés algo distinto de la clave
misma devuelta tal cual.

```ts
registerValidator('employeeId', { fn: (value) => typeof value === 'string' && /^ACME-\d{5}$/.test(value) });
vv.addLocale('en', { employeeId: 'Must be a valid employee ID.' }); // opcional — sin esto,
                                                                      // el mensaje de una falla
                                                                      // es literalmente "employeeId"
vv.string().check('employeeId');
```

Lanza sincrónicamente (un `Error` plano, no un `ValiValidError`) si `name` nunca se registró —
es una guarda de mal uso del programador, no una falla de validación.

## `.transform(fn)`

```ts
schema.transform<U>(fn: (value: Output, ctx: ParseContext) => U | typeof ABORT): TransformSchemaType<typeof schema, U>
```

Envuelve `schema` para que un parse exitoso se canalice a través de `fn`, produciendo un nuevo
tipo de output `U`. Corre DESPUÉS de que los checks propios de `schema` ya pasaron (contrastá
con `.preprocess()`, que corre antes de cualquier check). `fn` puede devolver un sentinel interno
`ABORT` para señalar falla sin un valor — en esta versión ese sentinel no se exporta desde
ningún subpath público, así que desde fuera de la librería la forma práctica de fallar un
`.transform()` es que `fn` llame a `ctx.addIssue({...})` él mismo y devuelva cualquier valor
placeholder; el issue agregado sigue fallando el parse sin importar lo que `fn` devuelva.

```ts
const CSV = vv.string().transform((s) => s.split(','));
CSV.safeParse('a,b,c'); // { success: true, data: ['a', 'b', 'c'] }
```

## `.pipe(target)`

```ts
schema.pipe<U>(target: Schema<U, any>): PipeSchemaType<typeof schema, typeof target>
```

Parsea con `schema` primero, luego alimenta el valor resultante a `target.parse()`. Útil para
pipelines de coerción:

```ts
vv.string().pipe(vv.coerce.number().int()); // parsea un string, luego coerciona+valida como int
```

## `.brand<B>()` / `.readonly()`

```ts
schema.brand<B extends string>(): Schema<Brand<Output, B>, Input>
schema.readonly(): Schema<Readonly<Output>, Input>
```

Ambos son **solo de tipo** — devuelven `this` con un tipo de TypeScript más amplio y no agregan
ningún check en runtime. `.brand()` tagea el tipo de output con un marker nominal para que dos
esquemas estructuralmente idénticos no sean intercambiables en TS; `.readonly()` marca el output
`Readonly<...>` para los consumidores.

## `.describe(text)` / `.meta(data)`

```ts
schema.describe(text: string): this                       // setea _metaInfo.description
schema.meta(data: Record<string, unknown>): this           // merge superficial en _metaInfo.data
```

Adjunta metadata de introspección — se lee de vuelta vía `FormController.fieldMeta()` (ver
[form-controller](./form-controller.md)) o tu propio tooling. Sin efecto de validación en
runtime.

## Hacia dónde seguir

- [Severity](../../guides/es/severity.md) y [RuleSets](../../guides/es/rulesets.md) — los dos
  campos del objeto de opciones compartidos por `.refine()`/`.superRefine()`.
- [Composition](./composition.md) — `.when()`/`.switchOn()`, también métodos de cadena de la
  clase base.
- [i18n-and-config](./i18n-and-config.md) — `registerValidator()`/`registerValidatorAsync()`
  completo.
