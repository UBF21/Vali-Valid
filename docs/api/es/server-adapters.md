# Referencia de API — Server adapters

Los tipos compartidos viven en el bundle de cada adaptador (importados internamente desde
`../core`, no importables de forma independiente como su propio subpath) — los tipos de abajo
son los que realmente vas a ver en las firmas públicas de cada adaptador.

## Tipos compartidos

```ts
interface ValidationSources {
  body?: AnySchema;
  query?: AnySchema;
  params?: AnySchema;
  headers?: AnySchema;
}

type ValidationOutcome =
  | { success: true; data: Record<string, unknown>; warnings?: Record<string, Record<string, string[]>> }
  | { success: false; errors: Record<string, Record<string, string[]>>; warnings?: Record<string, Record<string, string[]>> };

interface ProblemDetailsOptions {
  type?: string;
  title?: string;
  detail?: string;
}
```

`warnings` (en cualquiera de las dos ramas) está presente solo cuando al menos una fuente
produjo un issue no bloqueante (severidad `'warning'`/`'info'`) — ausente, no un objeto vacío,
en cualquier otro caso. Ver [Severity](../../guides/es/severity.md).

## Express — `vali-valid/server/express`

```ts
function validate(sources: ValidationSources, options?: { problemDetails?: boolean | ProblemDetailsOptions }):
  (req: ExpressLikeRequest, res: ExpressLikeResponse, next: NextFunction) => Promise<void>
```

En caso de éxito, adjunta los datos parseados a `req.validated` (y `req.validatedWarnings` si
dispararon issues no bloqueantes) y llama a `next()`. En caso de falla, responde
`res.status(400).json(...)` y nunca llama a `next()`.

```ts
app.post('/users', validate({ body: CreateUserDto }), (req, res) => {
  res.json(req.validated.body);
});
```

## Fastify — `vali-valid/server/fastify`

```ts
function validate(sources: ValidationSources, options?: { problemDetails?: boolean | ProblemDetailsOptions }):
  (request: FastifyLikeRequest, reply: FastifyLikeReply) => Promise<void>
```

Un hook `preHandler`. En caso de éxito, adjunta `request.validated`/`request.validatedWarnings`
y resuelve. En caso de falla, envía la respuesta directamente
(`reply.status(400).send(...)`) y resuelve sin llegar nunca al handler de la ruta.

```ts
fastify.post('/users', { preHandler: validate({ body: CreateUserDto }) }, (req, reply) => {
  reply.send(req.validated.body);
});
```

## Koa — `vali-valid/server/koa`

```ts
function validate(sources: ValidationSources, options?: { problemDetails?: boolean | ProblemDetailsOptions }):
  (ctx: KoaLikeContext, next: KoaNext) => Promise<void>
```

En caso de éxito, adjunta `ctx.state.validated`/`ctx.state.validatedWarnings` (la convención
propia de Koa para datos de app por request) y llama a `next()`. En caso de falla, setea
`ctx.status = 400` y `ctx.body`, sin llamar a `next()`. Koa no parsea el body por sí mismo —
requiere `koa-bodyparser` (o similar) antes de este middleware.

```ts
router.post('/users', validate({ body: CreateUserDto }), (ctx) => {
  ctx.body = ctx.state.validated.body;
});
```

## Hapi — `vali-valid/server/hapi`

```ts
function validate(sources: ValidationSources, options?: { problemDetails?: boolean | ProblemDetailsOptions }):
  (request: HapiLikeRequest, h: HapiLikeToolkit) => Promise<unknown>
```

Un lifecycle method para el array `options.pre` de una ruta. En caso de éxito, resuelve a los
datos parseados — Hapi los asigna a `request.pre.<assign>` según la propia entrada `pre` de la
ruta. En caso de falla, resuelve a `h.response({ errors }).code(400).takeover()` (o el envelope
de Problem Details).

```ts
server.route({
  method: 'POST',
  path: '/users',
  options: { pre: [{ method: validate({ body: CreateUserDto }), assign: 'validated' }] },
  handler: (request) => request.pre.validated.body,
});
```

**Sin slot sibling para warnings del camino exitoso**: el mecanismo `pre` de Hapi asigna el
valor de retorno tal cual a `request.pre.<assign>` — no hay lugar para también adjuntar
`warnings` sin romper cada consumer estilo `request.pre.validated.body`. Llamá al propio
`safeParseAsync()` del esquema directamente dentro del handler si necesitás warnings del camino
exitoso con este adaptador.

## Node `http` crudo — `vali-valid/server/node`

```ts
interface NodeValidationOptions {
  maxBodyBytes?: number; // default 1.000.000
  problemDetails?: boolean | ProblemDetailsOptions;
}

function withValidation(
  sources: ValidationSources,
  handler: (req: IncomingMessage, res: ServerResponse, validated: Record<string, unknown>, warnings?: Record<string, Record<string, string[]>>) => void | Promise<void>,
  options?: NodeValidationOptions,
): (req: IncomingMessage, res: ServerResponse, params?: unknown) => Promise<void>
```

El único adaptador sin framework por debajo — lee+parsea JSON el body stream él mismo (solo si
`sources.body` está configurado, chequeado incrementalmente contra `maxBodyBytes`, respondiendo
`413` si se excede en vez de seguir bufferizando) y parsea el query string desde `req.url` (solo
si `sources.query` está configurado). No tiene router, así que los parámetros de ruta no se
pueden extraer acá — el 3er argumento opcional de la función devuelta acepta parámetros ya
extraídos desde cualquier router mínimo que uses; `http.createServer(wrapped)` solo (sin
router) simplemente nunca lo pasa.

```ts
const server = http.createServer(
  withValidation({ body: CreateUserDto }, (req, res, validated, warnings) => {
    res.end(JSON.stringify(validated.body));
  }),
);
```

## NestJS — `vali-valid/server/nest`

```ts
class ValiValidPipe implements PipeTransform<unknown, Promise<unknown>> {
  constructor(schema: AnySchema, errorKey?: 'body' | 'query' | 'params' | 'headers', options?: { problemDetails?: boolean | ProblemDetailsOptions });
}

const ValidatedHeaders: (...) => ParameterDecorator; // reemplazo basado en createParamDecorator para @Headers()
```

Una instancia de `ValiValidPipe` por parámetro — el patrón idiomático `PipeTransform` de Nest,
no una sola llamada multi-fuente como los otros 5 adaptadores. En caso de éxito, devuelve el
valor parseado/coercionado (Nest lo inyecta como el valor del parámetro). En caso de falla,
lanza `BadRequestException` con `{ errors: { <key>: <forma de flatten()> } }` como cuerpo de la
respuesta.

```ts
@Post('users')
create(@Body(new ValiValidPipe(CreateUserDto)) body: vv.infer<typeof CreateUserDto>) {
  return body;
}
```

`errorKey` sobrescribe bajo qué clave se reporta el error — necesario cuando el propio
`ArgumentMetadata.type` de Nest no es `'body'`/`'query'`/`'param'`. **`@Headers()` no corre
pipes en absoluto** en Nest (un decorador no pipe-aware internamente) — usá `ValidatedHeaders`
en vez de `@Headers()` al validar headers con `ValiValidPipe`:

```ts
@Post('users')
create(@ValidatedHeaders(new ValiValidPipe(HeadersSchema, 'headers')) headers: vv.infer<typeof HeadersSchema>) {}
```

Misma salvedad de sin-slot-sibling que Hapi para warnings del camino exitoso — Nest inyecta el
valor de retorno de este pipe tal cual como el valor del parámetro.

**Limitación de Content-Type**: este adaptador no puede setear
`Content-Type: application/problem+json` aun cuando `problemDetails` está activo — el manejo de
excepciones default de Nest siempre serializa el cuerpo de una `HttpException` lanzada como
`application/json`. El cuerpo de la respuesta sigue recibiendo el envelope completo; solo el
header no se ve afectado. Ver [Problem Details](../../guides/es/problem-details.md).

## Garantía de cero dependencias

Los adaptadores de Express/Fastify/Koa/Hapi/Node crudo no importan ningún paquete de framework
en absoluto — cada uno valida contra una interfaz local tipada estructuralmente.
`@nestjs/common` es la única excepción, una peerDependency opcional para los tipos reales
`PipeTransform` de Nest.

## Hacia dónde seguir

- [Guía de adaptadores de servidor](../../guides/es/server-adapters.md) — el contrato
  compartido, cuándo usar cuál, y `queryParams()` para coercionar query strings.
- [Problem Details](../../guides/es/problem-details.md) — el opt-in RFC 7807, por adaptador.
