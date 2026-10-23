# Problem Details (RFC 7807)

[RFC 7807](https://www.rfc-editor.org/rfc/rfc7807) ("Problem Details for HTTP APIs") defines a
standard JSON shape for error responses: `{ type, title, status, detail }`, extensible with
additional members. Every one of vali-valid's 6 first-party server adapters can emit this shape
instead of the plain `{ errors }` body, opted into per-call.

## The shape

```ts
interface ProblemDetails {
  type: string;    // defaults to 'about:blank'
  title: string;    // defaults to 'Validation Failed'
  status: 400;
  detail: string;   // defaults to 'One or more fields failed validation.'
  errors: Record<string, Record<string, string[]>>; // the usual flatten() shape, keyed by source
  warnings?: Record<string, Record<string, string[]>>; // present only if any non-blocking issue fired
}
```

`errors` (and `warnings`, when present) ride along as extension members — RFC 7807 explicitly
allows additional members beyond the 5 standard ones, so this is purely additive: a consumer
already reading the plain `{ errors }` shape elsewhere in your API keeps working unchanged
wherever `problemDetails` isn't opted into.

## Opting in, per adapter

Every adapter's `validate()`/`withValidation()`/`ValiValidPipe` accepts a `problemDetails`
option — `true` for the defaults, or an object to override `type`/`title`/`detail`:

```ts
import { validate } from 'vali-valid/server/express';

app.post('/users', validate({ body: CreateUserDto }, { problemDetails: true }), handler);

app.post('/users', validate({ body: CreateUserDto }, {
  problemDetails: { type: 'https://example.com/probs/validation', title: 'Invalid request' },
}), handler);
```

On failure, the response is `400` with body:

```json
{
  "type": "about:blank",
  "title": "Validation Failed",
  "status": 400,
  "detail": "One or more fields failed validation.",
  "errors": { "body": { "email": ["Does not have email format."] } }
}
```

## Content-Type, per adapter

Every adapter except NestJS also sets `Content-Type: application/problem+json` on the response
when `problemDetails` is active:

| Adapter | Sets `Content-Type: application/problem+json`? |
|---|---|
| Express | Yes (`res.set(...)`) |
| Fastify | Yes (`reply.header(...)`) |
| Koa | Yes (`ctx.set(...)`) |
| Hapi | Yes (`res.type(...)`) |
| Raw Node `http` | Yes (`writeHead`'s content-type argument) |
| NestJS | **No** — see below |

**NestJS limitation**: Nest's default exception handling always serializes a thrown
`HttpException`'s body as `application/json`; changing the response's `Content-Type` requires a
custom `ExceptionFilter` registered globally (`app.useGlobalFilters(...)`) or per-route, which is
outside what a `PipeTransform` alone can reach into. The response **body** still gets the full
Problem Details envelope either way — only the header is unaffected.

## NestJS example

```ts
import { ValiValidPipe } from 'vali-valid/server/nest';

@Post('users')
create(@Body(new ValiValidPipe(CreateUserDto, undefined, { problemDetails: true })) body: vv.infer<typeof CreateUserDto>) {
  return body;
}
```

`ValiValidPipe` throws a `BadRequestException` whose body is the Problem Details envelope — Nest
serializes the exception itself.

## Where to go next

- [Server adapters](./server-adapters.md) — the full per-adapter contract, including the plain
  `{ errors }` shape when `problemDetails` is not used.
- [API reference: server-adapters](../../api/en/server-adapters.md) — `ProblemDetailsOptions`
  and the shared `ValidationOutcome` type.
