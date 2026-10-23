# Problem Details (RFC 7807)

[RFC 7807](https://www.rfc-editor.org/rfc/rfc7807) ("Problem Details for HTTP APIs") define una
forma JSON estándar para respuestas de error: `{ type, title, status, detail }`, extensible con
miembros adicionales. Cada uno de los 6 adaptadores de servidor propios de vali-valid puede
emitir esta forma en vez del cuerpo plano `{ errors }`, activada por llamada.

## La forma

```ts
interface ProblemDetails {
  type: string;    // default 'about:blank'
  title: string;    // default 'Validation Failed'
  status: 400;
  detail: string;   // default 'One or more fields failed validation.'
  errors: Record<string, Record<string, string[]>>; // la forma habitual de flatten(), con clave por source
  warnings?: Record<string, Record<string, string[]>>; // presente solo si disparó algún issue no bloqueante
}
```

`errors` (y `warnings`, cuando está presente) viajan como miembros de extensión — RFC 7807
permite explícitamente miembros adicionales más allá de los 5 estándar, así que esto es
puramente aditivo: un consumer que ya lee la forma plana `{ errors }` en otra parte de tu API
sigue funcionando sin cambios donde `problemDetails` no se activó.

## Activándolo, por adaptador

El `validate()`/`withValidation()`/`ValiValidPipe` de cada adaptador acepta una opción
`problemDetails` — `true` para los defaults, o un objeto para sobrescribir
`type`/`title`/`detail`:

```ts
import { validate } from 'vali-valid/server/express';

app.post('/users', validate({ body: CreateUserDto }, { problemDetails: true }), handler);

app.post('/users', validate({ body: CreateUserDto }, {
  problemDetails: { type: 'https://example.com/probs/validation', title: 'Invalid request' },
}), handler);
```

En caso de falla, la respuesta es `400` con cuerpo:

```json
{
  "type": "about:blank",
  "title": "Validation Failed",
  "status": 400,
  "detail": "One or more fields failed validation.",
  "errors": { "body": { "email": ["Does not have email format."] } }
}
```

## Content-Type, por adaptador

Cada adaptador excepto NestJS también setea `Content-Type: application/problem+json` en la
respuesta cuando `problemDetails` está activo:

| Adaptador | ¿Setea `Content-Type: application/problem+json`? |
|---|---|
| Express | Sí (`res.set(...)`) |
| Fastify | Sí (`reply.header(...)`) |
| Koa | Sí (`ctx.set(...)`) |
| Hapi | Sí (`res.type(...)`) |
| Node `http` crudo | Sí (el argumento content-type de `writeHead`) |
| NestJS | **No** — ver abajo |

**Limitación de NestJS**: el manejo de excepciones default de Nest siempre serializa el cuerpo de
una `HttpException` lanzada como `application/json`; cambiar el `Content-Type` de la respuesta
requiere un `ExceptionFilter` custom registrado globalmente (`app.useGlobalFilters(...)`) o por
ruta, algo fuera del alcance de un `PipeTransform` solo. El **cuerpo** de la respuesta sigue
recibiendo el envelope completo de Problem Details de todas formas — solo el header no se ve
afectado.

## Ejemplo con NestJS

```ts
import { ValiValidPipe } from 'vali-valid/server/nest';

@Post('users')
create(@Body(new ValiValidPipe(CreateUserDto, undefined, { problemDetails: true })) body: vv.infer<typeof CreateUserDto>) {
  return body;
}
```

`ValiValidPipe` lanza una `BadRequestException` cuyo cuerpo es el envelope de Problem Details —
Nest serializa la excepción por sí mismo.

## Hacia dónde seguir

- [Adaptadores de servidor](./server-adapters.md) — el contrato completo por adaptador,
  incluyendo la forma plana `{ errors }` cuando no se usa `problemDetails`.
- [Referencia de API: server-adapters](../../api/es/server-adapters.md) — `ProblemDetailsOptions`
  y el tipo compartido `ValidationOutcome`.
