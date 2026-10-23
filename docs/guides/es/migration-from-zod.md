# Viniendo de Zod

Esta guía es para desarrolladores que ya conocen Zod y quieren el camino más rápido para
leer/escribir esquemas de vali-valid. No es la guía de migración v3→v4 para usuarios existentes
de vali-valid — ver [`MIGRATION.md`](../../../MIGRATION.md) para eso.

## La forma general

| Zod | vali-valid |
|---|---|
| `z.object({...})` | `vv.object({...})` |
| `z.infer<typeof schema>` | `vv.infer<typeof schema>` |
| `schema.parse(x)` | `schema.parse(x)` — igual |
| `schema.safeParse(x)` | `schema.safeParse(x)` — misma forma: `{ success, data }` / `{ success, error }` |
| `z.ZodError` | `ValiValidError` |
| `error.flatten()` | `error.flatten()` — más simple: `Record<string, string[]>` directo, sin el split `fieldErrors`/`formErrors` |
| `error.format()` | `error.format()` — misma idea: un árbol con `_errors` por nodo |

La API de nivel superior es deliberadamente familiar — si conocés el modelo mental `parse`/
`safeParse` de Zod, la mayor parte de lo que cambia son nombres de métodos en cada tipo de
esquema, más un puñado de capacidades exclusivas de vali-valid (severity, rule sets, fechas
conscientes de timezone) que no tienen equivalente en Zod.

## Aliases delgados, por el costo del cambio

Un puñado de aliases de una línea existen solo para que la memoria muscular de Zod no se rompa
el primer día — delegan al método canónico propio de vali-valid, sin lógica separada:

| Zod | Alias en vali-valid (delega) | Nombre canónico en vali-valid |
|---|---|---|
| `z.string().min(n)` | `string().min(n)` | `string().minLength(n)` |
| `z.string().max(n)` | `string().max(n)` | `string().maxLength(n)` |
| `z.string().length(n)` | `string().length(n)` | `string().exactLength(n)` |
| `z.array(x).min(n)` | `array(x).min(n)` | `array(x).arrayMinLength(n)` |
| `z.array(x).max(n)` | `array(x).max(n)` | `array(x).arrayMaxLength(n)` |
| `z.array(x).length(n)` | `array(x).length(n)` | `array(x).arrayExactLength(n)` |
| `z.number().min(n)` | `number().min(n)` | `number().greaterThanOrEqual(n)` (inclusivo, igual a `z.number().min()`) |
| `z.number().max(n)` | `number().max(n)` | `number().lessThanOrEqual(n)` |

Los nombres canónicos son los que aparecen en códigos de error, claves de mensaje i18n y el
resto de esta documentación — aprendelos después de la primera semana.

## Primitivas

```ts
// Zod
z.string(); z.number(); z.boolean(); z.date(); z.bigint();
z.literal('x'); z.enum(['a', 'b']); z.nativeEnum(MyEnum);

// vali-valid
vv.string(); vv.number(); vv.boolean(); vv.date(); vv.bigint();
vv.literal('x'); vv.enum(['a', 'b'] as const); vv.nativeEnum(MyEnum);
```

## Objetos y composición

```ts
// Zod
const User = z.object({ id: z.number(), role: z.enum(['admin', 'user']) });
User.pick({ id: true });
User.omit({ role: true });
User.extend({ email: z.string() });
User.merge(Other);
User.partial();

// vali-valid — misma idea, array de keys en vez de un mapa de booleans para pick/omit
const User = vv.object({ id: vv.number(), role: vv.enum(['admin', 'user'] as const) });
User.pick(['id']);
User.omit(['role']);
User.extend({ email: vv.string() });
User.merge(Other);
User.partial();
```

`.strict()` / `.passthrough()` / `.catchall(schema)` funcionan igual que en Zod para manejo de
claves desconocidas.

## Uniones y uniones discriminadas

```ts
// Zod
z.union([A, B]);
z.discriminatedUnion('type', [Click, Keypress]);

// vali-valid
vv.union([A, B]);                               // o: A.or(B)
vv.discriminatedUnion('type', { click: Click, keypress: Keypress }); // objeto con clave, no array
```

El `discriminatedUnion()` de vali-valid también acepta un array de esquemas de objeto (vali-valid
infiere el valor literal de la clave discriminante de cada uno), si preferís no escribir la forma
con clave.

## Refinements

```ts
// Zod
schema.refine((v) => v.length > 0, 'Required');
schema.superRefine((v, ctx) => { if (bad) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Bad' }); });

// vali-valid — mismo diseño de dos niveles
schema.refine((v) => v.length > 0, 'Required');
schema.superRefine((v, ctx) => { if (bad) ctx.addIssue({ code: 'custom', message: 'Bad' }); });
```

`.refine()`/`.superRefine()` de vali-valid también aceptan una función `async` directamente —
detectada automáticamente, sin una variante async separada que recordar. Y ambas aceptan un
objeto de opciones que las versiones de Zod no tienen: `{ severity: 'warning' | 'info' }` (ver
[Severity](./severity.md)) y `{ ruleSet: 'step1' }` (ver [RuleSets](./rulesets.md)).

## Esquemas condicionales/con ramas

Zod no tiene una primitiva condicional de primera clase para siblings — recurrís a
`.superRefine()` con un `ctx.addIssue()` manual, o a una unión discriminada si las ramas son
estructuralmente distintas. vali-valid tiene una primitiva dedicada para "el esquema de este
campo cambia según el valor de un sibling":

```ts
vv.object({
  role: vv.enum(['admin', 'user'] as const),
  phone: vv.string().optional().when('role', { is: 'admin', then: vv.string().required() }),
});
```

Ver [Referencia de API: composition](../../api/es/composition.md#when) para `.when()` y
`.switchOn()`.

## Transforms, defaults, catch

```ts
// Zod
z.string().transform((s) => s.length);
z.string().default('x');
z.string().catch('fallback');
z.string().pipe(z.number());

// vali-valid — mismos nombres de método, misma semántica
vv.string().transform((s) => s.length);
vv.string().default('x');
vv.string().catch('fallback');
vv.string().pipe(vv.number());
```

## Lo que no tiene equivalente en Zod

Esto es exclusivo de vali-valid — no hay nada que "traducir" desde Zod porque Zod no tiene el
concepto:

- **Severity** (`{ severity: 'warning' | 'info' }` en `.refine()`/checks) — ver
  [Severity](./severity.md).
- **RuleSets** (`{ ruleSet: '...' }` + `ParseOptions.ruleSets`) — ver [RuleSets](./rulesets.md).
- **Checks de fecha conscientes del calendario con timezone** (`minAge`, `isWeekday`,
  `withinNext`, ...) — ver [Fechas y zonas horarias](./dates-and-timezones.md).
- **`toProblemDetails()`** (envelopes de error RFC 7807) en los 6 adaptadores de servidor
  propios — ver [Problem Details](./problem-details.md).
- **`DisplayNameResolver`** para mensajes i18n cross-field — ver [i18n](./i18n.md).
- **`FormController`**, un motor de formularios agnóstico de framework con paquetes propios de
  React/Vue/Svelte/Angular construidos sobre él — ver
  [Formularios y adaptadores de frontend](./forms-and-frontend-adapters.md).

## Hacia dónde seguir

- [Conceptos centrales](./core-concepts.md) — la diferencia de comportamiento clave a vigilar:
  encadenar muta, no clona.
- [Referencia de API](../../api/es/) — cada método, agrupado por área.
