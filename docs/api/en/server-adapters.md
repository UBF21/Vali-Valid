# API reference — Server adapters

Shared types live in each adapter's bundle (imported internally from `../core`, not
independently importable as their own subpath) — the types below are what you'll actually see in
each adapter's public signatures.

## Shared types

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

`warnings` (on either branch) is present only when at least one source produced a non-blocking
(`'warning'`/`'info'`-severity) issue — absent, not an empty object, otherwise. See
[Severity](../../guides/en/severity.md).

## Express — `vali-valid/server/express`

```ts
function validate(sources: ValidationSources, options?: { problemDetails?: boolean | ProblemDetailsOptions }):
  (req: ExpressLikeRequest, res: ExpressLikeResponse, next: NextFunction) => Promise<void>
```

On success, attaches parsed data to `req.validated` (and `req.validatedWarnings` if any
non-blocking issues fired) and calls `next()`. On failure, responds `res.status(400).json(...)`
and never calls `next()`.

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

A `preHandler` hook. On success, attaches `request.validated`/`request.validatedWarnings` and
resolves. On failure, sends the reply directly (`reply.status(400).send(...)`) and resolves
without ever reaching the route handler.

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

On success, attaches `ctx.state.validated`/`ctx.state.validatedWarnings` (Koa's own convention
for per-request app data) and calls `next()`. On failure, sets `ctx.status = 400` and `ctx.body`,
never calling `next()`. Koa doesn't parse the body itself — requires `koa-bodyparser` (or
similar) ahead of this middleware.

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

A lifecycle method for a route's `options.pre` array. On success, resolves to the parsed data —
Hapi assigns it to `request.pre.<assign>` per the route's own `pre` entry. On failure, resolves to
`h.response({ errors }).code(400).takeover()` (or the Problem Details envelope).

```ts
server.route({
  method: 'POST',
  path: '/users',
  options: { pre: [{ method: validate({ body: CreateUserDto }), assign: 'validated' }] },
  handler: (request) => request.pre.validated.body,
});
```

**No sibling slot for success-path warnings**: Hapi's `pre` mechanism assigns the return value
verbatim to `request.pre.<assign>` — there's no room to also attach `warnings` without breaking
every `request.pre.validated.body`-style consumer. Call the schema's own `safeParseAsync()`
directly inside the handler if you need success-path warnings with this adapter.

## Raw Node `http` — `vali-valid/server/node`

```ts
interface NodeValidationOptions {
  maxBodyBytes?: number; // default 1,000,000
  problemDetails?: boolean | ProblemDetailsOptions;
}

function withValidation(
  sources: ValidationSources,
  handler: (req: IncomingMessage, res: ServerResponse, validated: Record<string, unknown>, warnings?: Record<string, Record<string, string[]>>) => void | Promise<void>,
  options?: NodeValidationOptions,
): (req: IncomingMessage, res: ServerResponse, params?: unknown) => Promise<void>
```

The one adapter with no framework underneath it — reads+JSON-parses the body stream itself
(only if `sources.body` is configured, checked incrementally against `maxBodyBytes`, responding
`413` if exceeded instead of continuing to buffer) and parses the query string off `req.url`
(only if `sources.query` is configured). Has no router, so route params can't be extracted here
— the returned function's optional 3rd argument accepts them already-extracted from whatever
minimal router you use; `http.createServer(wrapped)` alone (no router) simply never passes it.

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

const ValidatedHeaders: (...) => ParameterDecorator; // createParamDecorator-based replacement for @Headers()
```

One `ValiValidPipe` instance per parameter — the idiomatic Nest `PipeTransform` pattern, not a
single multi-source call like the other 5 adapters. On success, returns the parsed/coerced value
(Nest injects it as the parameter's value). On failure, throws `BadRequestException` with
`{ errors: { <key>: <flatten() shape> } }` as the response body.

```ts
@Post('users')
create(@Body(new ValiValidPipe(CreateUserDto)) body: vv.infer<typeof CreateUserDto>) {
  return body;
}
```

`errorKey` overrides which key the error is reported under — needed whenever Nest's own
`ArgumentMetadata.type` isn't one of `'body'`/`'query'`/`'param'`. **`@Headers()` does not run
pipes at all** in Nest (a non-pipe-aware decorator internally) — use `ValidatedHeaders` instead
when validating headers with `ValiValidPipe`:

```ts
@Post('users')
create(@ValidatedHeaders(new ValiValidPipe(HeadersSchema, 'headers')) headers: vv.infer<typeof HeadersSchema>) {}
```

Same no-sibling-slot caveat as Hapi for success-path warnings — Nest injects this pipe's return
value verbatim as the parameter's value.

**Content-Type limitation**: this adapter cannot set `Content-Type: application/problem+json`
even when `problemDetails` is active — Nest's default exception handling always serializes a
thrown `HttpException`'s body as `application/json`. The response body still gets the full
envelope; only the header is unaffected. See [Problem Details](../../guides/en/problem-details.md).

## Zero-dependency guarantee

Express/Fastify/Koa/Hapi/raw-Node adapters import no framework package at all — each validates
against a structurally-typed local interface. `@nestjs/common` is the one exception, an optional
peerDependency for the real Nest `PipeTransform` types.

## Where to go next

- [Server adapters guide](../../guides/en/server-adapters.md) — the shared contract, when to use
  which, and `queryParams()` for coercing query strings.
- [Problem Details](../../guides/en/problem-details.md) — the RFC 7807 opt-in, per adapter.
