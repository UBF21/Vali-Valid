# Referencia de API — FormController

```ts
import { FormController, createStaleGuard } from 'vali-valid/form';
```

## Constructor

```ts
new FormController<S extends Shape>(schema: ObjectSchema<S>)
```

Construye un mapa de dependencias a partir de los campos de `schema` (los siblings observados
por `.when()`, más cualquier `.superRefine(fn, { watches })`) por adelantado, en tiempo de
construcción.

## `watchersOf(field)`

```ts
watchersOf(field: string): string[]
```

Devuelve los nombres de cada campo cuyo esquema está envuelto en `.when()` (o declara
`{ watches: [field] }` en un `.superRefine()`) dependiendo de `field`. Llamalo después de que
cambie el valor de un campo para saber qué campos sibling re-validar.

```ts
controller.watchersOf('password'); // ['confirmPassword']
```

## `fieldMeta(field)`

```ts
fieldMeta(field: keyof S): Record<string, unknown> | undefined
```

Devuelve lo que se haya pasado a la llamada `.meta({...})` de ese campo, o `undefined` si nunca
llamó `.meta()`. No lee el string `description` separado de `.describe()` — llamá a
`.meta({ description: '...' })` si querés que eso también se exponga acá.

## `validateField(field, value, allData, options?)`

```ts
validateField(field: keyof S, value: unknown, allData: Record<string, unknown>, options?: ParseOptions): string[] | null
```

Valida el nuevo `value` de un solo campo contra el snapshot completo `allData` (necesario porque
los campos dependientes de `.when()` requieren valores sibling), devolviendo solo los mensajes
de error bloqueantes de ese campo — `null` si es válido. Scopeado internamente a solo los checks
propios de ese campo (vía `schema.pick([field])`) cuando el esquema raíz no tiene su propio
check cross-field a nivel objeto (`.refine()`/`.superRefine()`), así que un check async lento en
otra parte del formulario no hace esperar a esta llamada; cae al parse del objeto completo
cuando la raíz sí tiene su propio check a nivel objeto.

Nunca incluye un issue con severidad `'warning'`/`'info'` — usá `validateFieldWithWarnings()`
para ambos.

## `validateFieldAsync(field, value, allData, options?)`

```ts
async validateFieldAsync(field: keyof S, value: unknown, allData: Record<string, unknown>, options?: ParseOptions): Promise<string[] | null>
```

Contraparte async de `validateField()`, para esquemas con reglas async.

## `validateFieldWithWarnings(field, value, allData, options?)`

```ts
validateFieldWithWarnings(field: keyof S, value: unknown, allData: Record<string, unknown>, options?: ParseOptions): { errors: string[] | null; warnings: string[] }
```

Como `validateField()`, pero devuelve tanto los errores bloqueantes COMO los mensajes no
bloqueantes (severidad `'warning'`/`'info'`) de este campo, de una sola llamada de parse.
`warnings` siempre es `[]` (nunca `null`) cuando no hay ninguno, así podés renderizarlo sin
condicionales.

## `validateFieldWithWarningsAsync(field, value, allData, options?)`

```ts
async validateFieldWithWarningsAsync(field: keyof S, value: unknown, allData: Record<string, unknown>, options?: ParseOptions): Promise<{ errors: string[] | null; warnings: string[] }>
```

Contraparte async.

## `validateArrayItem(field, value, options?)`

```ts
validateArrayItem(field: keyof S, value: unknown, options?: ParseOptions): string[] | null
```

Valida un solo elemento de array contra su esquema de ítem en aislamiento (ej. feedback en
vivo en un input de "agregar tag" antes de que se agregue al array), sin volver a correr los
checks propios del array completo (`.arrayMinLength()`/`.arrayUnique()`/etc., que solo tienen
sentido una vez que el ítem ya se commiteó). Lanza un `Error` plano si `field` no es un campo
`vv.array()`.

## `validateArrayItemAsync(field, value, options?)`

```ts
async validateArrayItemAsync(field: keyof S, value: unknown, options?: ParseOptions): Promise<string[] | null>
```

Contraparte async, para un esquema de ítem con reglas async.

## `validateArrayItemWithWarnings(field, value, options?)` / `validateArrayItemWithWarningsAsync(...)`

```ts
validateArrayItemWithWarnings(field: keyof S, value: unknown, options?: ParseOptions): { errors: string[] | null; warnings: string[] }
async validateArrayItemWithWarningsAsync(field: keyof S, value: unknown, options?: ParseOptions): Promise<{ errors: string[] | null; warnings: string[] }>
```

Como `validateArrayItem()`/`.validateArrayItemAsync()`, pero también devuelve los mensajes no
bloqueantes del ítem, de una sola llamada de parse.

## `validateAll(data, options?)`

```ts
validateAll(data: Record<string, unknown>, options?: ParseOptions): SafeParseResult<any>
```

Valida el formulario completo de una vez — pensado para validación en tiempo de submit. Un
passthrough delgado a `schema.safeParse()`; pasale el resultado a `.flatten()` para obtener
arrays de error por campo.

## `validateAllAsync(data, options?)`

```ts
async validateAllAsync(data: Record<string, unknown>, options?: ParseOptions): Promise<SafeParseResult<any>>
```

Contraparte async, para esquemas con reglas async.

## `flatten(result)`

```ts
flatten(result: SafeParseResult<any>): Record<string, string[]>
```

Convierte un resultado de `safeParse()`/`validateAll()` en la forma `{ nombreCampo: string[] }`
que una UI de formulario renderiza directamente bajo cada input. Devuelve `{}` en caso de
éxito, así podés spreadear incondicionalmente en el estado de errores. Solo issues bloqueantes.

## `flattenWarnings(result)`

```ts
flattenWarnings(result: SafeParseResult<any>): Record<string, string[]>
```

Como `flatten()`, pero para el subconjunto con severidad `'warning'`/`'info'` — funciona también
sobre un resultado EXITOSO (a diferencia de `flatten()`, que solo tiene algo para mostrar en
caso de falla), ya que los issues no bloqueantes de Severity viajan también en un `safeParse()`
exitoso.

## `createStaleGuard<T>()`

```ts
function createStaleGuard<T>(): (promise: Promise<T>) => Promise<T | undefined>
```

Protege contra la típica carrera de validación async de campo: dos pulsaciones de tecla
disparan dos llamadas a `validateFieldAsync()`, y la primera (más lenta) se resuelve DESPUÉS de
la segunda (más rápida). Envolver cada llamada en un guard por campo descarta un valor resuelto
de una llamada que ya fue superada por una más nueva — nunca suprime un rechazo, solo un valor
resuelto obsoleto.

```ts
const guard = createStaleGuard<string[] | null>();
const result = await guard(controller.validateFieldAsync('email', value, allData));
if (result === undefined) return; // una llamada más nueva ya superó a esta
setEmailErrors(result);
```

Creá un guard por campo (o por cualquier cosa que pueda competir consigo misma) —
`FormController` en sí es stateless, así que esto es la única pieza que necesita cada adaptador
de framework para evitar aplicar un resultado fuera de orden.

## Hacia dónde seguir

- [Severity](../../guides/es/severity.md) — los métodos conscientes de warnings de arriba, en
  contexto.
- [Formularios y adaptadores de frontend](../../guides/es/forms-and-frontend-adapters.md) — por
  qué un controller compartido en vez de 4 implementaciones separadas.
