# vali-valid

> Validación de esquemas para TypeScript — una API `parse`/`safeParse` al estilo Zod, ~60
> validadores incorporados, 5 idiomas, cero dependencias en runtime, y adaptadores propios para
> 6 frameworks de backend y 4 frameworks de frontend.

[![npm version](https://img.shields.io/npm/v/vali-valid?color=22d3ee&label=npm)](https://www.npmjs.com/package/vali-valid)
[![license](https://img.shields.io/npm/l/vali-valid?color=22d3ee)](https://github.com/UBF21/Vali-Valid/blob/main/LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-4f46e5)](https://www.typescriptlang.org/)

[🇬🇧 English](./README.md) | 🇪🇸 Español

---

## Por qué vali-valid

vali-valid cubre lo mismo que Zod/Yup/Valibot — validación schema-first con inferencia de tipos
completa — y agrega algunas cosas pensadas específicamente para formularios reales y APIs reales,
no solo para chequear la forma de un objeto.

### Severity — warnings que no bloquean el parse

La mayoría de los validadores son binarios: pasa o falla. vali-valid permite que un check sea
no-bloqueante, para que un formulario pueda mostrar "esta contraseña es débil" sin impedir que el
usuario la envíe:

```ts
import { vv } from 'vali-valid';

const PasswordSchema = vv.string()
  .minLength(8) // bloqueante — error por defecto
  .refine((pw) => /[A-Z]/.test(pw), 'Considerá agregar una mayúscula', { severity: 'warning' });

const result = PasswordSchema.safeParse('longenough');
// result.success === true — el warning viaja junto al resultado sin fallar el parse:
// result.warnings === [{ message: 'Considerá agregar una mayúscula', severity: 'warning', ... }]
```

### RuleSets — un esquema, distintos checks por paso

Un wizard multi-paso o un endpoint de actualización parcial suele necesitar un subconjunto
distinto de las reglas de un campo activo por paso, sin mantener a mano un esquema separado por
paso:

```ts
const SignupSchema = vv.object({
  email: vv.string().email(),
  password: vv.string()
    .minLength(8)
    .refine((pw) => pw.length >= 8, 'Muy corta', { ruleSet: 'step1' })
    .refine((pw) => /\d/.test(pw), 'Necesita un dígito', { ruleSet: 'step2' }),
});

SignupSchema.safeParse(data, { ruleSets: ['step1'] }); // solo corren los .refine() tageados step1
```

El tag `{ ruleSet: '...' }` está disponible en `.refine()`/`.superRefine()` — los validadores
incorporados con nombre (`.minLength()`, `.email()`, etc.) siempre corren sin importar
`ruleSets`.

### Validadores de fecha conscientes del calendario, con soporte real de zona horaria

`minAge()`/`maxAge()`/`dateBetween()`/`isWeekday()`/`isWeekend()`/`withinNext()`/`withinLast()`/
`isToday()` — cada uno acepta una zona horaria IANA por llamada, o cae a un default a nivel
proceso:

```ts
vv.setDefaultTimezone('America/Lima');

const BirthdateSchema = vv.date().minAge(18); // "al menos 18, hoy en hora de Lima"
vv.date().isWeekday(undefined, { timezone: 'Europe/Madrid' }); // sobrescribe el default para esta llamada
```

### Respuestas de error RFC 7807, en cada adaptador de backend

```ts
import { validate } from 'vali-valid/server/express';

app.post('/users', validate({ body: CreateUserDto }, { problemDetails: true }), (req, res) => {
  res.json(req.validated.body);
});
// En falla: 400, Content-Type: application/problem+json
// { type: 'about:blank', title: 'Validation Failed', status: 400, detail: '...', errors: {...} }
```

Cada uno de los 6 adaptadores de servidor (`vali-valid/server/<nombre>`) acepta esta misma opción
`{ problemDetails: true }` para usar el formato RFC 7807 directamente.

### i18n con resolver de nombres para mensajes cross-field

5 idiomas (en/es/pt/fr/de), incluyendo todo error estructural (`invalid_type`, `union`, `enum`,
...) — y un resolver para que un mensaje cross-field muestre una etiqueta legible en vez de la
clave cruda del campo:

```ts
vv.setDisplayNameResolver((field) => ({ startDate: 'Fecha de inicio' }[field] ?? field));

vv.object({ startDate: vv.date(), endDate: vv.date() })
  .dateAfterField('endDate', 'startDate');
// el mensaje interpola "Fecha de inicio", no "startDate"
```

### Adaptadores propios para 6 frameworks de backend y 4 de frontend

Express, Fastify, Koa, Hapi, Node `http` crudo, y NestJS tienen cada uno un adaptador delgado y
sin dependencias (`vali-valid/server/<nombre>`) construido sobre los mismos esquemas. En el
frontend, `FormController` (`vali-valid/form`) es el motor compartido detrás de los paquetes
`vali-valid-react`, `vali-valid-vue`, `vali-valid-svelte` y `vali-valid-angular` — escribís el
esquema una vez y lo usás tanto en el servidor como en cualquier framework de frontend que uses.

---

## vali-valid vs. Zod / Yup / Valibot

| | vali-valid | Zod | Yup | Valibot |
|---|---|---|---|---|
| Schema-first + inferencia TS completa | Sí | Sí | Parcial | Sí |
| Cero dependencias en runtime | Sí | Sí | No | Sí |
| Warnings no bloqueantes (`severity`) | Sí | No | No | No |
| Tags de reglas por paso (`ruleSets`) | Sí | No | No | No |
| Checks de fecha conscientes del calendario + timezone | Sí (incorporado) | No (`.refine()` manual) | No (`test` manual) | No (manual) |
| `toProblemDetails()` RFC 7807 | Sí (incorporado) | No | No | No |
| i18n incorporado, 5 idiomas | Sí (incorporado) | Paquete de la comunidad | Paquete de la comunidad | Paquete de la comunidad |
| Adaptadores propios para frameworks de servidor | Sí (6, incorporados) | No (comunidad) | No | No |
| Form controller + adaptadores de frontend propios | Sí (`vali-valid/form` + 4 paquetes) | No (comunidad) | Solo integración con Formik/RHF | No |
| Checks de dimensión/aspect-ratio de imagen, sin decodificar | Sí (incorporado) | No | No | No |
| Exportación a JSON Schema / OpenAPI | Sí (incorporado) | Vía `zod-to-json-schema` | No | Vía `@valibot/to-json-schema` |

Esta tabla compara capacidades incorporadas y propias — cualquiera de estos gaps generalmente se
puede cerrar con un paquete de la comunidad o unas líneas de código custom en las otras
librerías también. La diferencia de vali-valid es que todo esto viene en el paquete core, sin
instalar nada extra.

---

## Instalación

```bash
npm install vali-valid
```

Requiere Node >=14. Se recomienda TypeScript 5.5+ para la inferencia de tipos de estos docs,
aunque vali-valid funciona con cualquier versión razonablemente moderna de TS.

---

## Inicio rápido

```ts
import { vv } from 'vali-valid';

const LoginSchema = vv.object({
  email: vv.string().email(),
  password: vv.string().minLength(8),
});

type Login = vv.infer<typeof LoginSchema>;

const result = LoginSchema.safeParse({ email: 'bad', password: '123' });
if (!result.success) {
  console.log(result.error.flatten());
  // { email: ['Does not have email format.'], password: ['The field must have at least 8 characters.'] }
} else {
  const data: Login = result.data; // tipado completo
}
```

`parse()` lanza un `ValiValidError` si falla; `safeParse()` nunca lanza y devuelve
`{ success: true, data }` o `{ success: false, error }`. Ver la
[guía de inicio rápido](./docs/guides/es/quickstart.md) para el recorrido completo.

---

## Conceptos centrales

- **[Inicio rápido](./docs/guides/es/quickstart.md)** — instalación, primer esquema, `parse` vs.
  `safeParse`, `vv.infer<>`.
- **[Conceptos centrales](./docs/guides/es/core-concepts.md)** — los esquemas son
  inmutables/encadenables, `Issue`/`ValiValidError`, `criteriaMode`.
- **[Viniendo de Zod](./docs/guides/es/migration-from-zod.md)** — equivalencias lado a lado
  Zod → vali-valid.
- **[RuleSets](./docs/guides/es/rulesets.md)** — el patrón de wizard multi-paso, con ejemplo
  completo.
- **[Severity](./docs/guides/es/severity.md)** — warnings vs. errores, `hasBlockingIssues()`.
- **[Fechas y zonas horarias](./docs/guides/es/dates-and-timezones.md)** — todos los validadores
  de fecha, orden de resolución de timezone.
- **[Problem Details (RFC 7807)](./docs/guides/es/problem-details.md)** — `toProblemDetails()`,
  qué adaptadores lo soportan.
- **[i18n](./docs/guides/es/i18n.md)** — `setLocale()`, `DisplayNameResolver`, los 5 idiomas.
- **[Adaptadores de servidor](./docs/guides/es/server-adapters.md)** — resumen de los 6
  adaptadores de backend.
- **[Formularios y adaptadores de frontend](./docs/guides/es/forms-and-frontend-adapters.md)** —
  `FormController` y los 4 paquetes de framework construidos sobre él.

Los esquemas de objeto también soportan `.pick()`, `.omit()`, `.extend()`, `.merge()`,
`.partial()`, `.deepPartial()`, `.strict()`/`.passthrough()`/`.catchall(schema)` para manejo de
claves desconocidas, y `.dateAfterField()`/`.dateBeforeField()` para comparaciones de fecha
cross-field. Otras primitivas de composición: `vv.union([a, b])`/`a.or(b)`,
`vv.intersection(a, b)`/`a.and(b)`, `vv.discriminatedUnion('type', {...})`, `vv.tuple([a, b])`,
`vv.record(keySchema, valueSchema)`, `vv.set(itemSchema)`, `vv.map(keySchema, valueSchema)`,
`vv.lazy(() => Schema)` para recursión, `.when()`/`.switchOn()` para esquemas condicionales, y
`vv.codec()` para decode/encode bidireccional. Referencia completa:
[API docs](./docs/api/es/).

---

## Validación de archivos e imágenes

```ts
const ProfileFieldsSchema = vv.object({
  displayName: vv.string().minLength(2),
  resume: vv.file().maxSize(5 * 1024 * 1024).mimeType(['application/pdf']),
});

const AvatarSchema = vv.image()
  .mimeType(['image/*'])
  .minDimensions(200, 200)
  .aspectRatio(1, 1);

const avatarResult = await AvatarSchema.safeParseAsync(avatarFile);
```

`vv.image()` lee las dimensiones en píxeles directamente de los bytes de cabecera del archivo
(PNG/JPEG/GIF/WEBP/BMP/SVG) — sin decodificar la imagen completa, sin canvas/image-bitmap API, sin
dependencia en runtime. Ver [`docs/api/es/file-and-image.md`](./docs/api/es/file-and-image.md).

---

## Validación en backend — `vali-valid/server/*`

Seis adaptadores delgados sobre los mismos esquemas — Express, Fastify, Koa, Hapi, Node `http`
crudo, y NestJS — cada uno validando `body`/`query`/`params`/`headers` de forma independiente:

```ts
import { validate } from 'vali-valid/server/express';

app.post('/users', validate({ body: CreateUserDto }), (req, res) => {
  res.json(req.validated.body);
});
```

Los adaptadores de Express/Fastify/Koa/Hapi/Node crudo no tienen **ninguna dependencia en
runtime**; la única dependencia del adaptador de NestJS, `@nestjs/common`, es una peerDependency
opcional. Ver la [guía de adaptadores de servidor](./docs/guides/es/server-adapters.md).

---

## Formularios — `vali-valid/form`

`FormController` envuelve un `ObjectSchema` con validación por campo, tracking de dependencias
cross-field, y helpers conscientes de warnings para un formulario de inputs controlados. Es
agnóstico de framework — los paquetes `vali-valid-react`, `vali-valid-vue`, `vali-valid-svelte` y
`vali-valid-angular` construyen cada uno sus hooks/composables/stores sobre él. Ver la
[guía de formularios y adaptadores de frontend](./docs/guides/es/forms-and-frontend-adapters.md).

---

## Documentación

- **Guías** (conceptuales, un tema a la vez): [English](./docs/guides/en/) ·
  [Español](./docs/guides/es/)
- **Referencia de API** (cada export público, agrupado por área): [English](./docs/api/en/) ·
  [Español](./docs/api/es/)
- **Migrando desde v3**: [`MIGRATION.md`](./MIGRATION.md) — v4 es una reescritura schema-first
  con breaking changes del viejo motor `ValiValid`/`rule()`; [`vali-valid/compat`](./MIGRATION.md)
  es un shim transitorio para código v3 existente.

---

## Contribuir

Issues y pull requests son bienvenidos en
[github.com/UBF21/Vali-Valid](https://github.com/UBF21/Vali-Valid). Por favor corré
`npm run typecheck` y `npm test` antes de abrir un PR.

## Autor

**Felipe Rafael Montenegro Morriberon**
[https://fm-portafolio.netlify.app/](https://fm-portafolio.netlify.app/)

## Licencia

MIT — [UBF21/Vali-Valid](https://github.com/UBF21/Vali-Valid)
