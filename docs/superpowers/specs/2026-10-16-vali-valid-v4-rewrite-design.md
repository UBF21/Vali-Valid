# vali-valid v4 — Rewrite greenfield schema-first — Design Spec

> Estado: **LISTO PARA REVISIÓN DEL USUARIO** (9 rondas cerradas)
> Fecha: 2026-10-16
> Autor: Felipe R. Montenegro · asistido por Claude Code
> Versión actual: v3.1.0 → Objetivo: v4.0.0 (fundación) → v5.0.0 (ecosistema completo)

---

## Contexto

vali-valid es una librería de validación TypeScript framework-agnostic. v3.1.0 tiene un engine
**plano** (`FieldValidationConfig<T>[]`) orientado a formularios. El roadmap (13 features,
v4.0→v5.0) la lleva a competir con Zod como librería **schema-first** para DTOs en Node, manteniendo
sus diferenciadores: i18n en 5 idiomas, todos-los-errores-a-la-vez, `.when()`, adaptadores de framework.

## Decisiones macro (cerradas)

| Decisión | Elección | Nota |
|---|---|---|
| API de inferencia | **Raíces primitivas** (`vv.string()`/`vv.number()`/`vv.boolean()`…) | Idiomático = Zod; el tipo base sale de la raíz, no se deduce de validadores encadenados |
| Compat con v3 | **Break limpio de v4** | Se elimina el engine plano y `rule()` legacy; guía de migración |
| Alcance del diseño | **Arquitectura de todo el roadmap**, construir v4.0 primero | Evita callejones en v4.1→v5.0 |
| Camino arquitectónico | **C — rewrite greenfield, borrar legacy** | Núcleo `Schema` recursivo (árbol). Se **reusa** la lógica de los 74 validadores como predicados, no se reescribe |

### Eje arquitectónico

El modelo primario es un **árbol recursivo de `Schema`**. La validación de formulario plana
(`FormErrors` para React/forms) es una **proyección** de un object-schema, no el modelo base.

---

## Rondas de diseño

- [x] **Ronda 1 — Núcleo `Schema` y primitivos**: contrato base, parse/safeParse, shape de issues/errores, modelo sync/async, set de primitivos. ✅ cerrada
- [x] **Ronda 2 — Registry de validadores (F1)**: los 74 → predicados, `registerValidator()`, `.custom()`, async. ✅ cerrada
- [x] **Ronda 3 — Inferencia de tipos (F3)**: generic fantasma, optional/nullable/default, `vv.infer<T>`. ✅ cerrada
- [x] **Ronda 4 — Coerción y transforms (F4)**: `coerce`, pipeline de transforms, orden vs validación, efecto en el tipo. ✅ cerrada
- [x] **Ronda 5 — Composición (F5/F6)**: nested, array, union, discriminatedUnion, literal; paths de error. ✅ cerrada
- [x] **Ronda 6 — Condicional y errores simultáneos (F7/F8)**: `.when()`, criteriaMode. ✅ cerrada
- [x] **Ronda 7 — Ecosistema (F9/F10/F11)**: puntos de extensión toJSONSchema/toOpenAPI, codec, queryParams. ✅ cerrada
- [x] **Ronda 8 — i18n (F12) y proyección a forms/adaptadores**: addLocale/extendLocale/interpolación, cómo viven los 4 paquetes satélite tras el break. ✅ cerrada
- [x] **Ronda 9 — Packaging y calidad**: estructura de módulos, tree-shaking, build dual, estrategia de tests, versionado. ✅ cerrada

---

## Ronda 1 — Núcleo `Schema` y primitivos

### 1.1 Contrato base de `Schema`

Todo es un `Schema<Output, Input>`. Clase base abstracta con un método interno de parseo y métodos
públicos. (El segundo generic `Input` y los tipos fantasma se detallan en 3.1 — acá se omiten por
brevedad.)

```ts
abstract class Schema<Output = unknown, Input = Output> {
  // interno — cada nodo lo implementa; acumula issues en ctx, no tira
  abstract _parse(input: unknown, ctx: ParseContext): ParseResult<Output>;

  // públicos sync
  parse(input: unknown): Output;                 // tira ValiValidError si falla
  safeParse(input: unknown): SafeParseResult<Output>;

  // públicos async (solo necesarios si el schema contiene reglas async)
  parseAsync(input: unknown): Promise<Output>;
  safeParseAsync(input: unknown): Promise<SafeParseResult<Output>>;

  // self-wrappers fluidos (en TODO schema)
  optional(): Schema<Output | undefined>;
  nullable(): Schema<Output | null>;
  nullish(): Schema<Output | null | undefined>;
  default(value: Output | (() => Output)): Schema<Output>;
  catch(fallback: Output | (() => Output)): Schema<Output>;
  readonly(): Schema<Readonly<Output>>;
  array(): ArraySchema<Output>;
  or<S extends Schema>(other: S): UnionSchema<[this, S]>;

  // lógica custom
  refine(fn: (v: Output) => boolean, msg?: MessageArg): this;
  superRefine(fn: (v: Output, ctx: RefineContext) => void): this;
  transform<U>(fn: (v: Output) => U): Schema<U>;
  pipe<U>(target: Schema<U>): Schema<U>;

  // metadata
  describe(text: string): this;
  meta(data: Record<string, unknown>): this;
}

// preprocess es factory, no método: vv.preprocess(fn, schema)
```

**`_parse` nunca tira** — acumula issues en `ParseContext`. Solo `parse()`/`parseAsync()` tiran al
final si hubo issues. Esto garantiza la recolección de **todos** los errores a la vez (F8) por diseño.

### 1.2 Modelo sync/async — **DECISIÓN: `parse()` sync + `parseAsync()`**

- `parse()`/`safeParse()` son **sync**. Si el schema contiene alguna regla async, tiran un error de
  programación claro: *"este schema tiene reglas async; usá parseAsync()"*.
- `parseAsync()`/`safeParseAsync()` corren sync + async.
- Cada schema sabe si es async (`_hasAsync`) agregándolo al construirse (propaga hacia arriba en el árbol).

### 1.3 Shape del error — **DECISIÓN: árbol anidado tipado (headline) + issues canónico + `.flatten()`**

Internamente, **la fuente de verdad es un array de issues**:

```ts
type Issue = {
  path: (string | number)[];   // ['contacts', 0, 'city']
  code: string;                 // 'required' | 'email' | 'exactLength' | custom...
  message: string;              // ya resuelto por i18n
  // opcional por code: expected/received/min/max para debug e interop
};
```

`SafeParseResult<T>` es discriminado:

```ts
type SafeParseResult<T> =
  | { success: true;  data: T }
  | { success: false; error: ValiValidError };

class ValiValidError extends Error {
  issues: Issue[];                         // canónico
  format(): FormattedError<T>;             // 🌟 árbol anidado tipado que espeja el schema
  flatten(): { [path: string]: string[] }; // mapa plano { 'address.zip': ['...'] } — para forms
  // message/input heredados para el throw de parse()
}
```

- **`.format()`** es el formato estrella elegido: `error.format().address.zip` → `string[]`, tipado
  según la forma del schema. Para UIs anidadas.
- **`.flatten()`** deriva el mapa plano con paths serializados — es la **proyección a forms/React**
  (reemplaza el `FormErrors<T>` de v3). No se pierde ese consumidor.
- El array `issues` crudo sirve a DTOs (iterar, filtrar por `code`) y a F9 (toJSONSchema).

### 1.4 Set de primitivos y combinadores de v4.0 — **DECISIÓN: maximal**

Todo lo siguiente entra en v4.0 (paridad Zod + diferenciadores):

| Grupo | Miembros v4.0 |
|---|---|
| **Primitivos** | `string`, `number`, `boolean`, `date`, `bigint` |
| **Literales/enum** | `literal`, `enum` (string-union), `nativeEnum` (enum TS) |
| **Objeto** | `object` + `.pick/.omit/.extend/.merge/.partial/.deepPartial` · unknown-keys: **strip (default)** / `.strict()` / `.passthrough()` / `.catchall()` |
| **Colecciones** | `array`, `tuple` (+rest), `record`, `set`, `map` |
| **Combinadores** | `union`, `discriminatedUnion`, `intersection`, `lazy` (recursivo) |
| **Modificadores** | `optional`, `nullable`, `nullish`, `default`, `catch`, `readonly`, `brand` (nominal) |
| **Lógica custom** | `refine`, `superRefine`, `transform`, `pipe`, `preprocess` |
| **Metadata** | `describe`, `meta`, error-customization por schema (errorMap-style) |
| **Dominio** | los 74+ validadores built-in, vía RULE_REGISTRY (Ronda 2), expuestos como métodos de los primitivos que correspondan (ej. `vv.string().email().iban()`) |

> La **coerción** (`coerce.number/date/boolean/string`, F4) se diseña en Ronda 4 pero pertenece a v4.0.
> `.when()` (F7) e i18n extensible (F12) también son v4.0 (Rondas 6 y 8).

**Diferido al spec de features futuro** (`2026-10-16-vali-valid-future-features.md`) — son bolt-ons
*sobre* el core, el core nace preparado para soportarlos pero se implementan post-v4.0:
toJSONSchema/toOpenAPI (F9), codec (F10), queryParams (F11), schemas de file/image (async),
function/promise/instanceof schemas, primitivos raros (symbol/void/never).

### 1.5 Proyección a formulario (reemplazo de `FormErrors<T>` de v3)

Un `ObjectSchema` sabe proyectarse a la vista plana que los adaptadores de framework consumen:
`.flatten()` sobre el error + un modo de validación campo-a-campo derivado del árbol. Detalle en Ronda 8.

## Ronda 2 — Registry de validadores (F1)

### 2.1 Los dos switches mueren

El rewrite elimina por completo los dos switches duplicados de v3:
- El switch de `ValiValid.addValidation()` (~200 líneas) → **no hay engine**. Cada método de primitivo
  empuja un *check* que referencia su predicado; `_parse` del schema los corre en orden.
- El switch de `RuleBuilder.evaluateSyncRule()` (usado por `or/not/if`) → en el árbol, `union`/`.or()`/
  `.not()` evalúan corriendo el `_parse` de los sub-schemas hijos. **No se reimplementa** evaluación de
  ramas: se reusa el mismo `_parse`. Un solo camino de ejecución.

### 2.2 Validadores built-in — predicados reusados, métodos tipados por primitivo

La lógica pura de los 74 validadores (`validateEmail`, `validateInteger`, …) **se conserva** (regex y
algoritmos probados). Lo que cambia es el wiring: cada primitivo expone **solo** los validadores de su
grupo como métodos tipados.

```ts
class StringSchema extends Schema<string> {
  email(msg?: MessageArg)   { return this._check('email', validateEmail, msg); }
  minLength(n: number, msg?: MessageArg) { return this._check('minLength', v => validateMinLength(v, n), msg, { min: n }); }
  iban(msg?: MessageArg)    { return this._check('iban', validateIBAN, msg); }
  // ... solo validadores string
}
class NumberSchema extends Schema<number> {
  int(msg?: MessageArg)      { return this._check('integer', validateInteger, msg); }
  positive(msg?: MessageArg) { return this._check('numberPositive', validateNumberPositive, msg); }
  // ... solo validadores number
}
vv.string().email()   // ✓    vv.number().email()  // ✗ no existe en NumberSchema (type error)
```

`_check(code, fn, msg?, params?)` empuja `{ code, fn, msg, params }` a la lista de checks del schema.
El `code` sirve para i18n, para `issue.code`, y para `toJSONSchema` (futuro).

### 2.3 `RULE_REGISTRY` — rol acotado: plugins + i18n + `.check()`

Map mutable a nivel módulo. **No** está en el camino caliente de los built-in (esos llaman al predicado
directo). Su trabajo:
1. **Plugins** (`registerValidator` / `registerValidatorAsync`).
2. Válvula de escape **`.check(name, ...args)`** — resuelve un validador por nombre (built-in o plugin).
3. Mapeo `code → msgKey` para que i18n encuentre el mensaje.

```ts
type RuleEntry = {
  fn?: (v: unknown, ...args: any[]) => boolean;
  asyncFn?: (v: unknown, ...args: any[]) => Promise<boolean>;
  msg: (locale: Locale, params?: Record<string, unknown>) => string;
  group?: 'string' | 'number' | 'date' | 'array' | 'any';
};
const RULE_REGISTRY = new Map<string, RuleEntry>();
```

### 2.4 `registerValidator()` — ecosistema completo (F13)

```ts
registerValidator('CPF', {
  fn: (v) => isValidCPF(String(v)),
  msg: (locale) => locale === 'pt' ? 'CPF inválido.' : 'Invalid CPF.',
  group: 'string',
});
registerValidatorAsync('UniqueEmail', {
  asyncFn: async (v) => !(await db.users.findOne({ email: v })),
  msg: () => 'Este email ya está registrado.',
});

vv.string().check('CPF')             // uso
vv.string().check('UniqueEmail')     // marca el schema como async
```

**Type augmentation** vía declaration merging para que `.check()` autocomplete nombres registrados:

```ts
declare module 'vali-valid' {
  interface CustomValidators { CPF: true; EAN13: true }
}
// .check(name) acepta keyof CustomValidators | <built-in codes>
```

### 2.5 Tree-shaking — registro local por primitivo

**DECISIÓN: cada módulo de primitivo registra/posee sus validadores al cargarse.** Importar solo
`vv.string()` no arrastra el código de los validadores de `number`/`date`/`file`. El bundler elimina los
módulos no usados.

- Cuidado con `sideEffects`: el registro de `code→msg` en `RULE_REGISTRY` debe ser **local al módulo del
  primitivo** (se evalúa al importar ese primitivo), no un `registry.ts` central que importe los 74.
- `package.json` ya tiene `"sideEffects": false` — mantenerlo exige que el registro no sea un efecto
  secundario global. Los built-in viven como métodos (tree-shakeables con la clase); el registry solo se
  puebla para `.check()`/plugins, de forma lazy.

## Ronda 3 — Inferencia de tipos (F3)

### 3.1 Generic fantasma: input + output

**DECISIÓN: cada `Schema` lleva DOS tipos fantasma — input y output.**

```ts
abstract class Schema<Output = unknown, Input = Output> {
  declare readonly _output: Output;   // phantom (no existe en runtime)
  declare readonly _input: Input;     // phantom
}
```

`vv` es a la vez valor y namespace de tipos (merge `const vv` + `declare namespace vv`):

```ts
namespace vv {
  export type infer<S extends Schema>  = S['_output'];   // = output (igual que roadmap / z.infer)
  export type output<S extends Schema> = S['_output'];   // alias explícito
  export type input<S extends Schema>  = S['_input'];    // tipo ANTES de parsear
}
```

- La mayoría de los schemas tienen `Input === Output`.
- `transform<U>` → `Schema<U, Input>` (output cambia, input se mantiene).
- `coerce.number()` → `Schema<number, unknown>` (output number, input unknown).
- `default(v)` → output requerido, input opcional (ver 3.2).
- `codec` (futuro) → input/output explícitos de decode/encode.

### 3.2 Inferencia de objeto con claves opcionales reales

**DECISIÓN: `.optional()`/`.default()` producen clave opcional real, no unión requerida.**

Maquinaria de tipos estilo Zod (separar claves requeridas de opcionales):

```ts
type InferObjectOutput<Shape extends Record<string, Schema>> =
  Flatten<
    { [K in RequiredKeys<Shape>]:  Shape[K]['_output'] } &
    { [K in OptionalKeys<Shape>]?: Shape[K]['_output'] }
  >;
// OptionalKeys = claves cuyo schema incluye undefined en su _input (optional/default)
```

Efecto en el tipo:

| Modificador | `_output` | clave en objeto (output) | clave en objeto (input) |
|---|---|---|---|
| `vv.string()` | `string` | requerida | requerida |
| `.optional()` | `string \| undefined` | opcional `name?` | opcional |
| `.nullable()` | `string \| null` | requerida | requerida |
| `.nullish()` | `string \| null \| undefined` | opcional | opcional |
| `.default('x')` | `string` | **requerida** (siempre hay valor) | **opcional** |

### 3.3 brand (nominal) + readonly

**DECISIÓN: brand con symbol único; readonly shallow.**

```ts
declare const __brand: unique symbol;
type Brand<T, B extends string> = T & { readonly [__brand]: B };

vv.number().brand<'UserId'>()   // Schema<Brand<number,'UserId'>>
vv.string().readonly()          // Schema<Readonly<string>>  (shallow, 1 nivel)
```

### 3.4 Schemas recursivos (`lazy`) — anotación explícita obligatoria

TS no infiere tipos recursivos solos. Patrón documentado: anotar el tipo y usar `vv.lazy`.

```ts
type Category = { name: string; subs: Category[] };
const Category: Schema<Category> = vv.object({
  name: vv.string(),
  subs: vv.lazy(() => Category).array(),
});
```

## Ronda 4 — Coerción y transforms (F4)

### 4.1 Orden de operaciones (pipeline de un schema)

**DECISIÓN: orden fijo.** El `_parse` de cada schema aplica:

```
input
  → preprocess(fn)            (si existe; vv.preprocess)
  → coerce                    (si es un coerce-schema: input → tipo base)
  → type-check                (¿es del tipo base? string/number/…)
  → mutadores mismo-tipo      (trim/toLowerCase/… — string→string, no cambian tipo)
  → validadores (checks)      (email/minLength/… — acumulan issues)
  → transform(fn, ctx)        (TERMINAL si cambia el tipo)
  → output
```

### 4.2 Transform terminal + `pipe` para re-validar

**DECISIÓN:**
- Mutadores built-in **mismo-tipo** (`trim`, `toLowerCase`, `toUpperCase`, …) corren in-chain antes de
  los validadores. No cambian el tipo, así que `vv.string().trim().minLength(3)` es válido.
- `.transform(fn)` genérico que **cambia el tipo** es **terminal**: no se pueden encadenar validadores
  del tipo viejo después. Para validar el resultado → `.pipe(otroSchema)`.

```ts
vv.string().trim().minLength(3)      // mutador + validador, OK
  .transform(s => s.length)          // string → number (terminal)
  .pipe(vv.number().positive())      // re-valida el number
```

### 4.3 `transform(value, ctx)` + async

**DECISIÓN:** transform recibe `ctx` para reportar issues y abortar; puede ser async (marca el schema async).

```ts
vv.string().transform((s, ctx) => {
  const n = parseInt(s, 10);
  if (Number.isNaN(n)) { ctx.addIssue('notNumber'); return ctx.ABORT; }
  return n;
});
vv.string().transform(async (id) => await fetchUser(id));   // → schema async
```

`ctx.ABORT` es un símbolo centinela: si se devuelve, el valor queda inválido y no propaga aguas abajo.

### 4.4 Coerción — `vv.coerce.*` con semántica superior a Zod

**DECISIÓN: coerce es un conjunto de schemas raíz con `_input = unknown`.** Coerción **inteligente**,
no `Number()`/`Boolean()` crudos:

```ts
vv.coerce.number()    // Number(input); rechaza '' y NaN  → Schema<number, unknown>
vv.coerce.string()    // String(input)                     → Schema<string, unknown>
vv.coerce.date()      // new Date(input); rechaza Invalid Date
vv.coerce.boolean()   // 'true'/'1'/'yes'/'on'  → true
                      // 'false'/'0'/'no'/'off'/'' → false
                      // otro → error   (Zod daría true para 'false')
```

`vv.coerce.boolean()` es un **diferenciador explícito** sobre Zod (su `z.coerce.boolean` usa `Boolean()`
y convierte `'false'` en `true`). Se documenta y se testea como ventaja.

## Ronda 5 — Composición: nested, array, union, discriminatedUnion (F5/F6)

### 5.1 Anidamiento = schema como valor (se elimina `vv.nested`)

**DECISIÓN:** anidar es poner un schema directo como valor de campo. No existe `vv.nested()`.

```ts
const Address = vv.object({ city: vv.string().minLength(2), zip: vv.string().exactLength(5) });
const User = vv.object({
  name: vv.string(),
  address: Address,              // objeto anidado
  contacts: vv.array(Address),   // array de objetos
});
```

### 5.2 Construcción de `path` en `ParseContext`

Cada nodo compuesto empuja su segmento al descender y lo saca al subir:

```ts
// ObjectSchema._parse: por cada campo k → ctx.path.push(k); child._parse(...); ctx.path.pop()
// ArraySchema._parse:  por cada índice i → ctx.path.push(i); item._parse(...); ctx.path.pop()
```

Resultado: `error.format().address.city`, `error.format().contacts[0].city`, y en `.flatten()`
`'address.city'` / `'contacts[0].city'`.

### 5.3 Recolección de errores en contenedores

**DECISIÓN:** array y object recolectan **todos** los errores de todos los items/campos por defecto
(soporta F8). El short-circuit es opt-in vía `criteriaMode: 'firstError'` (Ronda 6). Checks de nivel
contenedor (`arrayMinLength`, `arrayUnique`) se evalúan además de los errores por item.

### 5.4 `union` — issue limpio + ramas anidadas

**DECISIÓN:** si ninguna rama pasa, un issue `code:'union'` con mensaje limpio + `unionErrors[]`
(los issues de cada rama) para debug.

```ts
const Id = vv.union([ vv.string().uuid(), vv.number().int() ]);
// falla ambas →
// { code:'union', path:['id'], message:'No coincide ninguna variante',
//   unionErrors: [ [{code:'uuid',...}], [{code:'integer',...}] ] }
```

### 5.5 `discriminatedUnion` — mapa **y** array (ambas formas)

**DECISIÓN: soportar las dos.** Lookup O(1) por el valor del discriminador (no prueba todas las ramas).

```ts
// Forma mapa (roadmap) — el literal del discriminador se inyecta automáticamente:
vv.discriminatedUnion('type', {
  click:    vv.object({ x: vv.number(), y: vv.number() }),
  keypress: vv.object({ key: vv.string() }),
});

// Forma array (estilo Zod) — cada schema declara su literal:
vv.discriminatedUnion('type', [
  vv.object({ type: vv.literal('click'), x: vv.number() }),
  vv.object({ type: vv.literal('keypress'), key: vv.string() }),
]);
```

Ambas infieren la unión discriminada:
`{ type:'click'; x:number; y:number } | { type:'keypress'; key:string }`.
Si el valor del discriminador no matchea ninguna rama → issue `code:'invalid_discriminator'` con las
opciones válidas.

### 5.6 `literal`, `enum`, `nativeEnum`, `intersection`, `lazy`

- `vv.literal(v)` — acepta exactamente `v` (string/number/boolean); `_output` = el literal.
- `vv.enum(['a','b'])` — string-union; `_output = 'a' | 'b'`.
- `vv.nativeEnum(MyEnum)` — enum TS; `_output` = el tipo del enum.
- `vv.intersection(A, B)` / `.and()` — `_output = A & B`.
- `vv.lazy(() => S)` — resuelve `S` perezosamente (recursión); requiere anotación explícita (3.4).

## Ronda 6 — Condicional `.when()` (F7) + errores simultáneos (F8)

### 6.1 Acceso a hermanos: `ctx.parent` / `ctx.root` (reemplaza `_watchMap`)

`ParseContext` lleva referencias al contenedor en curso:

```ts
interface ParseContext {
  path: (string | number)[];
  parent: Record<string, unknown> | undefined;  // objeto que contiene al campo actual
  root: unknown;                                 // input top-level
  issues: Issue[];
  criteriaMode: 'all' | 'firstError';
}
```

`.when('contactMethod', …)` lee `ctx.parent.contactMethod`. No hace falta un mapa de watch para el
parseo. (La dependencia de watch **para la proyección a forms** —revalidar hermanos al cambiar un
campo— se **deriva estáticamente** de las declaraciones `.when()`; detalle en Ronda 8.)

### 6.2 API `.when()` — completa

**DECISIÓN:** `is` acepta valor literal o predicado; uno o varios campos observados; `then`/`otherwise`
son schemas.

```ts
// is literal + otherwise:
email: vv.string().when('method', {
  is: 'email',
  then: vv.string().email(),       // required implícito por el then
  otherwise: vv.string().optional(),
}),

// predicado multi-campo:
notes: vv.string().when(['country', 'state'], {
  is: (country, state) => country === 'US' && !state,
  then: vv.string().minLength(2),
}),
```

### 6.3 `.when()` es runtime-only — **no cambia el tipo inferido**

**DECISIÓN:** el campo conserva su tipo base declarado; `.when()` solo decide qué reglas corren en
runtime. `email: vv.string().when(...)` infiere `string`, no una unión de then/otherwise. Mantiene la
inferencia sana y es lo que los formularios esperan.

> Implicación: si querés que el campo sea opcional a nivel tipo, declaralo `.optional()` en la base;
> `.when()` no lo hará opcional en el tipo aunque el `otherwise` sea `optional()`.

### 6.4 Errores simultáneos (F8) + `criteriaMode`

**DECISIÓN: `criteriaMode` en parse-time, valores `'all'` (default) | `'firstError'`.**

```ts
S.safeParse(data);                             // 'all'
S.safeParse(data, { criteriaMode: 'firstError' });
```

- `'all'` (default): recolecta **todos** los errores — de campos requeridos, de formato y
  **condicionales** — en una sola pasada. Es el comportamiento que el bug de Zod 4.0.7+ rompió.
- `'firstError'`: corta al primer issue por campo.
- Se propaga por el árbol vía `ctx.criteriaMode`.

**F8 es diferenciador documentado**: tests explícitos que demuestren que un error condicional
(`state` requerido cuando `country==='US'`) aparece **junto** a los errores de `name`/`email`, no en
lugar de ellos. Se comunica en README como ventaja vs Zod.

## Ronda 7 — Puntos de extensión para el ecosistema (F9/F10/F11)

> Estos features se **implementan post-v4.0** (ver `future-features.md`). Esta ronda solo fija los
> hooks en el core para que entren sin tocar `_parse`/`Issue`/inferencia.

### 7.1 F9 — toJSONSchema/toOpenAPI: serializador central tree-shakeable

**DECISIÓN:** visitor en su propio módulo (`vali-valid/jsonschema`) que recorre el árbol leyendo
`node.checks[].code` + `params` + `node.meta`. Los nodos del core **no** llevan código de serialización.

```ts
import { toJSONSchema } from 'vali-valid/jsonschema';
toJSONSchema(UserSchema);   // draft-07
```

- Requisito que el core ya cumple: cada check guarda `{ code, params }` (Ronda 2) y cada schema tiene
  `meta`/`describe` (Ronda 1/3). El mapeo `code → keyword JSON Schema` vive en el serializador.
- Validadores propios sin equivalente (IBAN, creditCard) → se emiten como `x-vali-valid: { code }`.
- Si no importás `/jsonschema`, nada de esto pesa en el bundle.

### 7.2 F10 — codec: `_encode` reservado en el contrato base

**DECISIÓN:** la clase `Schema` declara `_encode(value): unknown { return value }` (identidad por
defecto) desde v4.0. Object/array ya recorren hijos llamando `_encode`.

```ts
abstract class Schema<O, I> {
  abstract _parse(input: unknown, ctx: ParseContext): ParseResult<O>;  // = decode
  _encode(value: O): unknown { return value; }                         // default identidad
}
```

El módulo futuro `vali-valid/codec` solo agrega el nodo `VvCodec` que sobrescribe `_encode`, más
`ObjectSchema.encode()` público que recorre hijos. **El core no cambia después.**

### 7.3 F11 — queryParams: bolt-on puro

**DECISIÓN:** `vv.queryParams(shape)` es una factory externa (`vali-valid/queryparams`) = `ObjectSchema`
con coerce implícito por campo + `getAll` para arrays. **No requiere ningún concepto nuevo en el core
agnóstico** — se construye 100% encima de object + coerce (Ronda 4/5).

```ts
import { queryParams } from 'vali-valid/queryparams';
const Search = queryParams({
  page: vv.coerce.number().int().default(1),
  tags: vv.string().array(),   // ?tags=a&tags=b → ['a','b']
});
```

## Ronda 8 — i18n (F12) + proyección a forms/adaptadores

### 8.1 i18n extensible — set completo

**DECISIÓN:** mensajes con **variables nombradas** + `addLocale`/`extendLocale` + cadena de fallback +
`detectLocale` agnóstico.

```ts
// Formato nuevo: params nombrados (v3 era posicional (n)=>...)
type MessageFn = (params: Record<string, unknown>, locale: Locale) => string;
// cada mensaje: required: 'Campo obligatorio.' | minLength: ({min}) => `Mínimo ${min}.`

vv.addLocale('ca', {                // locale nuevo; hereda de 'en' lo que falte
  required: 'Camp obligatori.',
  minLength: ({ min }) => `Mínim ${min} caràcters.`,
});
vv.extendLocale('es', { required: 'Este campo no puede estar vacío.' });  // override parcial
vv.setLocale(vv.detectLocale(navigator.language));   // 'es-MX' → 'es' → 'en'
```

- `detectLocale(code)` parsea y aplica fallback (`es-MX` → `es` → `en`). **No** accede a `navigator`/
  `process` por sí mismo (core agnóstico) — el dev pasa el string.
- Los 5 locales actuales (en/es/pt/fr/de) se migran al formato de params nombrados.

### 8.2 Resolución de locale — SSR-safe

**DECISIÓN:** override por `parse` + default global; nunca se muta estado global por request.

```ts
vv.setLocale('en');                      // default global del proceso
S.safeParse(data, { locale: 'fr' });     // override por llamada (SSR-safe)
```

El mensaje se resuelve al construir el `Issue` (lazy), leyendo `ctx.locale ?? globalLocale`.

### 8.3 Proyección a forms — `vali-valid/form` (FormController)

**DECISIÓN:** un módulo aparte `vali-valid/form` con `FormController` que envuelve un `ObjectSchema`.
Mantiene el core enfocado en parse y le da a los adaptadores exactamente lo que necesitan. Agnóstico de
framework, tree-shakeable.

```ts
import { FormController } from 'vali-valid/form';
const fc = new FormController(UserSchema);

fc.validateField('email', value, allData);  // string[] | null  (corre solo ese campo + sus .when)
fc.watchersOf('country');                    // ['state','notes'] — derivado estáticamente de .when()
fc.flatten(result);                          // { 'address.zip': ['...'] }  (reemplaza FormErrors<T>)
fc.validateAll(data);                        // delega en schema.safeParse
```

- `watchersOf` se calcula **una vez** recorriendo el árbol y registrando las dependencias declaradas por
  cada `.when(field, …)` — reemplaza el `_watchMap` dinámico de v3.
- Los 4 paquetes satélite (`vali-valid-react` `useValiValid`, vue, svelte, angular) se **reescriben**
  para consumir `FormController` en vez del engine plano v3.

### 8.4 Migración v3 → v4 — guía + shim opcional

**DECISIÓN:** `MIGRATION.md` (tabla v3→v4) + módulo opcional `vali-valid/compat`.

```ts
// Transición — deprecado, se elimina en v5:
import { ValiValid, rule } from 'vali-valid/compat';
// Emula la API v3 (new ValiValid(configs), rule().build()) sobre el core v4 por dentro.
```

- El shim es un **import aparte** — no contamina el core ni el entry principal `vali-valid`.
- Baja la fricción del salto v3→v4 para proyectos existentes y para los satélites durante su reescritura.

## Ronda 9 — Packaging y calidad

### 9.1 Estrategia de exports — named primario + `vv` de conveniencia

**DECISIÓN:** named exports tree-shakeables como camino primario; `vv` namespace como conveniencia.

```ts
import { object, string, number, union, coerce } from 'vali-valid';   // máximo tree-shaking
import { vv } from 'vali-valid';                                       // DX / migración desde Zod
```

- Cada primitivo es una **función factory** con named export (`string()`, `number()`, `object()`…).
  `vv` es un objeto que los re-agrupa; se documenta que usar `vv` tiende a arrastrar más al bundle.
- `"sideEffects": false` se mantiene (ningún factory tiene efectos globales al importarse).

### 9.2 Subpath exports

| Subpath | Contenido | Release |
|---|---|---|
| `vali-valid` | `vv` + named exports (primitivos, combinadores, coerce, i18n, infer types) | v4.0 |
| `vali-valid/form` | `FormController` (proyección a forms) | v4.0 |
| `vali-valid/compat` | shim de la API v3 (deprecado, se borra en v5) | v4.0 |
| `vali-valid/jsonschema` | `toJSONSchema`/`toOpenAPI` (serializador) | v4.1+ |
| `vali-valid/codec` | nodo `VvCodec` + `encode` | v4.1+ |
| `vali-valid/queryparams` | `queryParams` factory | v4.1+ |

### 9.3 Estructura de `src/`

```
src/
  core/          Schema base, ParseContext, Issue, ValiValidError, ParseResult
  schemas/       string.ts, number.ts, boolean.ts, date.ts, bigint.ts,
                 object.ts, array.ts, tuple.ts, record.ts, set.ts, map.ts,
                 union.ts, discriminated-union.ts, intersection.ts,
                 literal.ts, enum.ts, native-enum.ts, lazy.ts
  modifiers/     optional, nullable, nullish, default, catch, readonly, brand, when
  coerce/        coerce.number/string/boolean/date
  registry/      RULE_REGISTRY, registerValidator(Async), .check resolution
  validators/    los 74 predicados puros (reusados de v3, re-homed)
  i18n/          en/es/pt/fr/de (formato params nombrados) + addLocale/extendLocale/detectLocale
  form/          FormController (subpath vali-valid/form)
  compat/        shim v3 (subpath vali-valid/compat)
  index.ts       named exports + vv namespace
```

### 9.4 Testing — unit + type-level + diferenciadores, ≥90%

**DECISIÓN:** Vitest con tres capas:
1. **Unit runtime** por schema/validador (parse/safeParse, cada check, cada coerce).
2. **Type-level** con `expectTypeOf` — la red de seguridad de la inferencia:
   `infer`/`input`/`output`, claves opcionales, brand, discriminatedUnion, lazy.
3. **Diferenciadores** (tests-demostración, además de correctitud):
   - F8: 3 errores simultáneos (requerido + formato + condicional) en una pasada.
   - `coerce.boolean('false') === false` (vs Zod que da `true`).
   - `.when()` condicional declarativo end-to-end.

Cobertura mínima **≥90%** (es la fundación; supera el default global de 80%).

### 9.5 Build y release

- **tsup** dual ESM/CJS (se mantiene), con los subpaths de 9.2 como entry points múltiples.
- **v4.0.0** = este spec (core + primitivos + object + colecciones + combinadores + modificadores +
  custom + coerce + `.when` + i18n + form + compat). F9/F10/F11/file → v4.1+/v5.0 (`future-features.md`).
- **bench/** — suite de benchmarks (parse throughput) vs Zod y Valibot, para respaldar con evidencia el
  objetivo "altamente eficiente".

---

## Arquitectura — vista integrada

```
                       ┌─────────────────────────────────────────┐
  input ─────────────▶ │  Schema._parse(input, ctx)               │
                       │   preprocess → coerce → type-check →      │
                       │   mutadores → checks → transform          │
                       │   (acumula Issue[] en ctx, NUNCA tira)    │
                       └───────────────┬─────────────────────────┘
                                       │
        ┌──────────────────────────────┼───────────────────────────┐
        │ nodos compuestos descienden empujando path a ctx          │
        │ object/array/union/discriminatedUnion/intersection/lazy   │
        └──────────────────────────────┬───────────────────────────┘
                                       │
         parse() ─────────────────────▶│ si hay issues → throw ValiValidError
         safeParse() ─────────────────▶│ { success, data } | { success:false, error }
                                       │   error.format() (árbol) / .flatten() (plano) / .issues
         parseAsync()/safeParseAsync ─▶│ corre también checks/transforms async

   RULE_REGISTRY ── plugins (registerValidator) + .check() + code→msg(i18n)
   vv.infer/input/output ── tipos fantasma _output/_input por nodo
   vali-valid/form ── FormController: validateField / watchersOf / flatten
   vali-valid/compat ── shim API v3 sobre el core v4
```

### Validación del diseño contra features diferidos (chequeo bisagra)

| Feature futuro | Hook que lo habilita | ¿Core preparado? |
|---|---|---|
| F9 toJSONSchema | `check.code`+`params`, `meta`, visitor externo | ✅ 7.1 |
| F10 codec | `Schema._encode` identidad en base | ✅ 7.2 |
| F11 queryParams | object + coerce, factory externa | ✅ 7.3 |
| file/image async | modelo `parseAsync` + `_hasAsync` | ✅ 1.2 |
| F13 plugins | RULE_REGISTRY + `.check()` + declaration merging | ✅ 2.3/2.4 |









