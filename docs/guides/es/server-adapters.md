# Adaptadores de servidor

vali-valid viene con 6 adaptadores de backend propios, cada uno un wrapper delgado que valida
hasta 4 fuentes de request — `body`/`query`/`params`/`headers` — contra los mismos esquemas que
usarías en cualquier otra parte de tu app. Esta guía te orienta a través de los 6; para la API
completa por adaptador (formas de request/response, opciones), ver
[Referencia de API: server-adapters](../../api/es/server-adapters.md) o los comentarios de
código de cada adaptador.

| Subpath | Framework | Import |
|---|---|---|
| `vali-valid/server/express` | Express | `import { validate } from 'vali-valid/server/express'` |
| `vali-valid/server/fastify` | Fastify | `import { validate } from 'vali-valid/server/fastify'` |
| `vali-valid/server/koa` | Koa | `import { validate } from 'vali-valid/server/koa'` |
| `vali-valid/server/hapi` | Hapi | `import { validate } from 'vali-valid/server/hapi'` |
| `vali-valid/server/node` | Node `http` crudo | `import { withValidation } from 'vali-valid/server/node'` |
| `vali-valid/server/nest` | NestJS | `import { ValiValidPipe } from 'vali-valid/server/nest'` |

## El contrato compartido

Cada adaptador recibe un objeto `ValidationSources` — `{ body?, query?, params?, headers? }`,
cada uno un `AnySchema` — y sigue la misma regla: **una fuente que no configurás nunca se lee y
nunca aparece en la respuesta de error**, sin importar lo que el request real realmente
contenga. En caso de éxito, los datos parseados/coercionados de cada fuente CONFIGURADA se
adjuntan en algún lugar idiomático del framework (nunca sobrescribiendo el `body`/`query`/
`params` propio del request).

En caso de falla, cada adaptador responde (o lanza/corta en seco, para Nest/Hapi) con la misma
forma de error: `{ errors: { <source>: { <campo>: [<mensaje>, ...] } } }` — exactamente la
salida de `ValiValidError.flatten()`, con clave por source. Pasá `{ problemDetails: true }` para
obtener el envelope RFC 7807 en su lugar — ver [Problem Details](./problem-details.md).

## Cuándo usar cuál

- **Express / Fastify / Koa**: `validate(sources)` devuelve un middleware/hook/handler que
  insertás directo en tu routing existente — la forma idiomática de agregar validación en cada
  framework.
- **Hapi**: `validate(sources)` devuelve un lifecycle method pensado para el array
  `options.pre` de una ruta — el mecanismo propio e idiomático de pre-handler de Hapi.
- **NestJS**: una instancia de `ValiValidPipe` por parámetro (`@Body()`, `@Query()`,
  `@Param()`), el patrón idiomático `PipeTransform` de Nest — no una sola llamada con `sources`
  como los otros 5.
- **Node `http` crudo**: usá `withValidation()` cuando no tenés ningún framework — acá ES el
  framework, así que también bufferea+parsea JSON el body del request él mismo (con un tope de
  1.000.000 bytes por defecto contra crecimiento de memoria sin límite) y parsea el query string
  desde `req.url`.

## Garantía de cero dependencias

Los adaptadores de Express/Fastify/Koa/Hapi/Node crudo tienen **cero dependencias en runtime** —
ninguno `import`ea el paquete `express`/`fastify`/`koa`/`@hapi/hapi`; cada uno trabaja contra una
interfaz local tipada estructuralmente que matchea solo el puñado de propiedades que realmente
toca en el request/response real. `@hapi/hapi` es solo una devDependency, usada para testear el
adaptador de Hapi contra el framework real.

El adaptador de NestJS es la única excepción: `@nestjs/common` es una peerDependency opcional
(nunca se instala automáticamente) — se necesitan los tipos propios de Nest
`PipeTransform`/`BadRequestException`/`createParamDecorator` para implementar un pipe real de
Nest, no un stand-in estructural.

## Componiendo con coerción de query-strings

Los query strings siempre son texto crudo. Pasá un esquema [`queryParams()`](#query-strings)
(de `vali-valid/queryparams`) como la fuente `query` en vez de un `object(...)` plano para
obtener coerción implícita de tipo antes de validar:

```ts
import { number } from 'vali-valid';
import { queryParams } from 'vali-valid/queryparams';
import { validate } from 'vali-valid/server/express';

validate({ query: queryParams({ page: number().int() }) });
```

## Query strings — `vali-valid/queryparams`

`queryParams(shape, options?)` envuelve una shape normal con coerción para que los campos
`number()`/`boolean()`/`date()` funcionen directo contra texto crudo de query string, sin
necesitar `vv.coerce.*`:

```ts
import { number, string, boolean } from 'vali-valid';
import { queryParams, queryParamsFromSearchParams } from 'vali-valid/queryparams';

const Search = queryParams({
  page: number().int().greaterThanOrEqual(1).default(1), // "3" -> 3
  active: boolean().default(true),                        // "false" -> false
  tags: string().array().optional(),                       // ?tags=a&tags=b -> ['a', 'b']
}).strict();

Search.safeParse(req.query); // Express/Fastify/Nest: ya tiene la forma correcta
Search.safeParse(queryParamsFromSearchParams(new URL(location.href).searchParams)); // browser
```

Un valor que no parece ser del tipo declarado falla con un issue dedicado `invalidQueryParam`
que nombra el parámetro y el tipo esperado — nunca una coerción silenciosa a `NaN` o un valor
incorrecto. Un campo escalar que recibe la misma clave dos veces (`?sort=asc&sort=desc`) toma el
**último** valor por defecto; pasá `{ repeatedKeyStrategy: 'first' | 'all' }` como segundo
argumento de `queryParams()` para cambiar eso.

## Notas por adaptador

- **Express**: asume que un body parser (`express.json()`) corre antes de este middleware.
- **Fastify**: basado en `preHandler`; en caso de falla envía la respuesta directamente y nunca
  llama al handler de la ruta.
- **Koa**: Koa no parsea el body por sí mismo — agregá `koa-bodyparser` (o similar) antes de
  este middleware. Se adjunta a `ctx.state.validated`, la convención propia de Koa para datos de
  app por request.
- **Hapi**: Hapi parsea payloads JSON por sí mismo, sin plugin extra necesario. En un resultado
  EXITOSO, un warning no bloqueante no tiene un slot sibling donde viajar — el mecanismo `pre`
  de Hapi asigna el valor de retorno tal cual a `request.pre.<assign>`. Llamá al esquema
  directamente dentro del handler si necesitás warnings en el camino exitoso con este adaptador.
- **Node `http` crudo**: no tiene router propio — el 3er argumento opcional del handler devuelto
  acepta parámetros de ruta ya extraídos desde cualquier router mínimo que uses. Exceder
  `maxBodyBytes` (default 1.000.000) responde `413` en vez de seguir bufferizando.
- **NestJS**: `@Headers()` no corre pipes en absoluto en Nest — usá el decorador propio del
  adaptador `ValidatedHeaders` en vez de `@Headers()` al validar headers con `ValiValidPipe`.
  Misma salvedad de sin-slot-sibling que Hapi para warnings del camino exitoso — llamá a
  `schema.safeParseAsync()` directamente dentro del handler si los necesitás.

## Hacia dónde seguir

- [Referencia de API: server-adapters](../../api/es/server-adapters.md) — tipos exactos
  (`ValidationSources`, `ValidationOutcome`, `ProblemDetailsOptions`) y firmas por adaptador.
- [Problem Details](./problem-details.md) — el opt-in RFC 7807 compartido por los 6.
