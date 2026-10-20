# `vali-valid/server` — diseño

**Fecha:** 2026-10-20
**Estado:** Aprobado por el usuario, listo para `writing-plans`.

## Contexto y objetivo

vali-valid v4 ya tiene el engine de validación (schema-first), `FormController` (forms),
`vali-valid/compat` (shim v3), y `vali-valid/queryparams` (F11, recién implementado con
coerción implícita + `invalidQueryParam` + `repeatedKeyStrategy`). Falta la pieza de **backend**:
un paquete al estilo FluentValidation que conecte schemas vali-valid a 4 runtimes de servidor
(Express, Fastify, NestJS, Node.js puro) de forma idiomática en cada uno, reusando todo lo ya
construido (`.strict()` para DTOs, `queryParams()` para querystrings, `safeParseAsync()` para
refines async).

## Alcance

Los 4 frameworks de una (Express, Fastify, NestJS, Node puro), no por fases. Fuentes a validar:
**body + query + params + headers**.

## Decisiones cerradas

### 1. Arquitectura — core compartido + adapters delgados

```
src/server/
  core.ts            — validateSources(): lógica compartida, sin dependencia de ningún framework
  express/index.ts    — validate({...}) → middleware (req,res,next)
  fastify/index.ts    — validate({...}) → preHandler hook
  nest/index.ts        — ValiValidPipe (implements PipeTransform<unknown, Promise<unknown>>)
  node/index.ts        — withValidation({...}, handler) → wrapper para http.createServer
```

Subpaths publicados (mismo patrón que `/form`, `/compat`, `/queryparams`):
`vali-valid/server/express`, `vali-valid/server/fastify`, `vali-valid/server/nest`,
`vali-valid/server/node`. `core.ts` NO se publica como subpath propio — es implementación interna
compartida por los 4 adapters.

**Por qué este enfoque y no los otros dos evaluados:**
- *Implementación independiente por framework* (sin core compartido): descartado — duplica 4
  veces la lógica de merge de fuentes y el shape del error, riesgo de desincronización.
- *Una función con flag de framework*: descartado — mezclaría los tipos de `req`/`res` de los 4
  frameworks en una sola firma, y es peor para tree-shaking que subpaths separados.

### 2. Dependencias — cero en 3 de 4, peerDependency opcional en Nest

- Express/Fastify/Node puro: **cero dependencias reales**, ni siquiera de tipos en runtime — las
  firmas (`req`/`res`/`next`, `preHandler`, `http.IncomingMessage`/`ServerResponse`) son
  estructurales (duck-typed vía TS, sin `import` de los paquetes `express`/`fastify` en el código
  publicado). Los paquetes reales solo se usan como **devDependencies** para testear los adapters
  contra una instancia real de cada framework.
- NestJS: `@nestjs/common` como **peerDependency** (nunca se bundlea ni se instala sola; el
  consumidor Nest ya la tiene) — porque `PipeTransform` es una interfaz real que `ValiValidPipe`
  implementa. Mismo patrón que usan `class-validator`/integraciones de Zod con Nest. Esta es la
  única excepción documentada a la regla "cero deps de runtime" de `CLAUDE.md` del proyecto, y es
  una peer, no una dependencia instalada automáticamente.

### 3. Independencia de fuentes

`validate({ body?, query?, params?, headers? })` recibe un objeto donde **cada key es opcional**.
Una fuente sin key configurada **nunca se toca** — ni se valida ni puede aparecer en la respuesta
de error. Si solo se configura `query` y falla, la respuesta es `{ errors: { query: {...} } }`
sin trazas de `body`/`params`. Las fuentes configuradas se validan **en paralelo**
(`Promise.all` internamente en `validateSources()`), así que un fallo en una fuente no bloquea
que se reporte simultáneamente el fallo de otra en la misma respuesta.

Para NestJS la independencia viene gratis por la arquitectura del framework: no hay "un pipe con
3 configuraciones" — hay un `ValiValidPipe` **por parámetro**
(`@Body(new ValiValidPipe(dto))`, `@Query(new ValiValidPipe(search))`,
`@Param(new ValiValidPipe(paramsSchema))`), cada uno independiente por diseño de Nest.

### 4. Shape del error — reusa `.flatten()`, no se inventa nada nuevo

```json
{
  "errors": {
    "body": { "email": ["Invalid email format."], "password": ["Too short."] },
    "query": { "page": ["Query parameter \"page\" must be a valid number."] }
  }
}
```

Cada fuente que falló mapea a `Record<string, string[]>` — exactamente lo que
`ValiValidError.flatten()` ya produce (lo mismo que usa `FormController.flatten()` internamente).
`validateSources()` simplemente llama `.flatten()` por cada fuente fallida y las agrupa bajo su
key. Ninguna fuente que pasó, o que no fue configurada, aparece en `errors`.

### 5. API de wiring por framework — explícito, sin magia

**Express** — middleware normal en la ruta:
```ts
import { validate } from 'vali-valid/server/express';
app.post('/users', validate({ body: CreateUserDto }), (req, res) => {
  res.json(req.validated.body); // ya parseado/coercido
});
```

**Fastify** — `preHandler` en las options de la ruta:
```ts
import { validate } from 'vali-valid/server/fastify';
fastify.post('/users', { preHandler: validate({ body: CreateUserDto }) }, (req, reply) => {
  reply.send(req.validated.body);
});
```

**NestJS** — Pipe por parámetro, al estilo estándar de Nest:
```ts
import { ValiValidPipe } from 'vali-valid/server/nest';
@Post('users')
create(@Body(new ValiValidPipe(CreateUserDto)) body: vv.infer<typeof CreateUserDto>) {
  return body;
}
```

**Node puro** — se envuelve el handler explícitamente (no hay router/framework que lo dispare solo):
```ts
import { withValidation } from 'vali-valid/server/node';
const server = http.createServer(withValidation({ body: CreateUserDto }, (req, res, validated) => {
  res.end(JSON.stringify(validated.body));
}));
```

En los 4 casos el disparador es que el usuario lo conecta explícitamente en la definición de la
ruta/handler — consistente con el resto de vali-valid (sin efectos globales, sin auto-engancharse
a nada).

No se agregan helpers sueltos por fuente (`validateBody()`/`validateQuery()`/`validateParams()`)
para Express/Fastify — `validate({...})` combinado cubre los 3 casos (una fuente, dos, o las
tres) pasando solo las keys necesarias.

### 6. Flujo de datos y manejo de error — por adapter

**Express/Fastify** (`validate({ body?, query?, params? })`):
1. Por cada key presente en la config, corre `schema.safeParseAsync(req.body|req.query|req.params)`
   en paralelo.
2. Todas pasan → `req.validated = { body?, query?, params? }` (solo las configuradas) y continúa
   (`next()` en Express; retorno normal en el hook de Fastify).
3. Alguna falla → responde `res.status(400).json({ errors: {...} })` con solo las fuentes que
   fallaron, y corta ahí — el handler nunca se llama.

**NestJS** (`ValiValidPipe.transform(value, metadata)`):
- Corre `schema.safeParseAsync(value)`. Si falla, lanza `BadRequestException` con
  `{ errors: { <fuente>: {...} } }` como response body — Nest serializa la excepción con su propio
  mecanismo, no se reimplementa nada de HTTP. Si pasa, devuelve el valor parseado (Nest lo inyecta
  en el parámetro reemplazando el valor crudo, comportamiento estándar de cualquier Pipe). La
  "fuente" para el shape del error la determina `metadata.type` que Nest ya provee a todo
  `PipeTransform` — reporta `'body'`/`'query'`/`'param'` de forma confiable para
  `@Body()`/`@Query()`/`@Param()`, pero `@Headers()` reporta `'custom'` en Nest (no tiene su
  propio valor de `type`). Para `headers`, `ValiValidPipe` usa `'headers'` como key fija en el
  shape de error en vez de confiar en `metadata.type` para ese caso — detalle a confirmar con un
  test real de Nest durante la implementación, no solo contra el tipo documentado.

**Node puro** (`withValidation({ body?, query?, params? }, handler)`):
1. Si hay `body` configurado: lee el stream (`req.on('data'/'end')`) y `JSON.parse` — un parseo
   fallido produce el mismo shape de error (`invalidJsonBody`), no revienta el proceso.
2. `query` se extrae con `url.parse(req.url, true).query` (Node nativo, sin deps).
3. `params`: Node puro no tiene router, así que no puede extraerlos solo de la URL — el caller los
   pasa ya extraídos (ej. desde su propio router mínimo) como tercer argumento de
   `withValidation()`.
4. Mismo merge y misma respuesta 400 que los demás adapters; si todo pasa, llama
   `handler(req, res, validated)`.

## Testing

- **Core (`src/server/core.ts`)**: unitario puro — merge de fuentes, independencia (configurar
  solo `query` nunca toca `body`/`params`), paralelismo real (un refine async lento en una fuente
  no bloquea que se reporte el fallo sync de otra), shape exacto del error agregado.
- **Cada adapter**: integración contra el objeto real del framework. `express`/`fastify`/
  `@nestjs/common`+`@nestjs/testing` como **devDependencies** (nunca runtime). Node puro contra
  `http` nativo con un cliente real. Verificar en cada uno: wiring correcto
  (`req.validated`/inyección del Pipe), status 400 + shape de error en fallo, passthrough del dato
  coercido en éxito, independencia de fuentes confirmada contra el framework real (no solo contra
  el core mockeado).
- Mismo gate que el resto del repo: coverage ≥95%/90%, `typecheck`, `build` de los 4 subpaths
  nuevos (+ el core interno, no publicado).

## Fuera de alcance (explícitamente diferido)

- Helpers sueltos por fuente para Express/Fastify (`validateBody()` etc.) — decisión explícita de
  no agregarlos, `validate({...})` combinado alcanza.
- Soporte de `onError` configurable / excepción custom en vez de 400 JSON directo — se decidió
  responder 400 JSON estandarizado siempre; si en el futuro se necesita, es un parámetro opcional
  nuevo, no un rediseño.
- Cualquier adapter de framework fuera de los 4 (Koa, Hapi, etc.) — no pedido, no se diseña.
