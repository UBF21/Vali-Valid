# Server adapters

vali-valid ships 6 first-party backend adapters, each a thin wrapper validating up to 4 request
sources — `body`/`query`/`params`/`headers` — against the exact same schemas you'd use anywhere
else in your app. This guide orients you across all 6; for the full per-adapter API (request/
response shapes, options), see [API reference: server-adapters](../../api/en/server-adapters.md)
or each adapter's own source comments.

| Subpath | Framework | Import |
|---|---|---|
| `vali-valid/server/express` | Express | `import { validate } from 'vali-valid/server/express'` |
| `vali-valid/server/fastify` | Fastify | `import { validate } from 'vali-valid/server/fastify'` |
| `vali-valid/server/koa` | Koa | `import { validate } from 'vali-valid/server/koa'` |
| `vali-valid/server/hapi` | Hapi | `import { validate } from 'vali-valid/server/hapi'` |
| `vali-valid/server/node` | Raw Node `http` | `import { withValidation } from 'vali-valid/server/node'` |
| `vali-valid/server/nest` | NestJS | `import { ValiValidPipe } from 'vali-valid/server/nest'` |

## The shared contract

Every adapter is given a `ValidationSources` object — `{ body?, query?, params?, headers? }`,
each an `AnySchema` — and follows the same rule: **a source you don't configure is never read
and never appears in the error response**, regardless of what the real request actually
contains. On success, the parsed/coerced data for every CONFIGURED source is attached
somewhere framework-idiomatic (never overwriting the request's own `body`/`query`/`params`).

On failure, every adapter responds (or throws/short-circuits, for Nest/Hapi) with the same error
shape: `{ errors: { <source>: { <field>: [<message>, ...] } } }` — exactly
`ValiValidError.flatten()`'s output, keyed by source. Pass `{ problemDetails: true }` to get the
RFC 7807 envelope instead — see [Problem Details](./problem-details.md).

## When to use which

- **Express / Fastify / Koa**: `validate(sources)` returns a middleware/hook/handler you drop
  straight into your existing routing — the idiomatic way to add validation to each framework.
- **Hapi**: `validate(sources)` returns a lifecycle method meant for a route's `options.pre`
  array — Hapi's own idiomatic pre-handler mechanism.
- **NestJS**: one `ValiValidPipe` instance per parameter (`@Body()`, `@Query()`, `@Param()`), the
  idiomatic Nest `PipeTransform` pattern — not a single `sources` call like the other 5.
- **Raw Node `http`**: use `withValidation()` when you have no framework at all — it IS the
  framework here, so it also buffers+JSON-parses the request body itself (capped at 1,000,000
  bytes by default against unbounded memory growth) and parses the query string off `req.url`.

## Zero-dependency guarantee

Express/Fastify/Koa/Hapi/raw-Node adapters have **zero runtime dependencies** — none of them
`import` the `express`/`fastify`/`koa`/`@hapi/hapi` package; each works against a structurally-
typed local interface matching just the handful of properties it actually touches on the real
request/response object. `@hapi/hapi` is only a devDependency, used to test the Hapi adapter
against the real framework.

The NestJS adapter is the one exception: `@nestjs/common` is an optional **peerDependency**
(never auto-installed) — Nest's own `PipeTransform`/`BadRequestException`/`createParamDecorator`
types are needed to implement a real Nest pipe, not a structural stand-in.

## Composing with query-string coercion

Query strings are always raw text. Pass a [`queryParams()`](#query-strings) schema (from
`vali-valid/queryparams`) as the `query` source instead of a plain `object(...)` to get implicit
string→type coercion before validation runs:

```ts
import { number } from 'vali-valid';
import { queryParams } from 'vali-valid/queryparams';
import { validate } from 'vali-valid/server/express';

validate({ query: queryParams({ page: number().int() }) });
```

## Query strings — `vali-valid/queryparams`

`queryParams(shape, options?)` wraps a normal shape with coercion so `number()`/`boolean()`/
`date()` fields work directly against raw query-string text, with no `vv.coerce.*` needed:

```ts
import { number, string, boolean } from 'vali-valid';
import { queryParams, queryParamsFromSearchParams } from 'vali-valid/queryparams';

const Search = queryParams({
  page: number().int().greaterThanOrEqual(1).default(1), // "3" -> 3
  active: boolean().default(true),                        // "false" -> false
  tags: string().array().optional(),                       // ?tags=a&tags=b -> ['a', 'b']
}).strict();

Search.safeParse(req.query); // Express/Fastify/Nest: already the right shape
Search.safeParse(queryParamsFromSearchParams(new URL(location.href).searchParams)); // browser
```

A value that doesn't look like the declared type fails with a dedicated `invalidQueryParam`
issue naming the parameter and the expected type — never a silent coercion to `NaN` or a wrong
value. A scalar field fed the same key twice (`?sort=asc&sort=desc`) takes the **last** value by
default; pass `{ repeatedKeyStrategy: 'first' | 'all' }` as `queryParams()`'s second argument to
change that.

## Per-adapter notes

- **Express**: assumes a body parser (`express.json()`) runs ahead of this middleware.
- **Fastify**: `preHandler`-based; on failure it sends the reply directly and never calls the
  route handler.
- **Koa**: Koa doesn't parse the body itself — add `koa-bodyparser` (or similar) ahead of this
  middleware. Attaches to `ctx.state.validated`, Koa's own convention for per-request app data.
- **Hapi**: Hapi parses JSON payloads itself, no extra plugin needed. On a SUCCESS result, a
  non-blocking warning has no sibling slot to ride along in — Hapi's `pre` mechanism assigns the
  return value verbatim to `request.pre.<assign>`. Call the schema directly inside the handler if
  you need success-path warnings here.
- **Raw Node `http`**: has no router of its own — the returned handler's optional 3rd argument
  accepts already-extracted route params from whatever minimal router you use. Exceeding
  `maxBodyBytes` (default 1,000,000) responds `413` instead of continuing to buffer.
- **NestJS**: `@Headers()` does not run pipes at all in Nest — use the adapter's own
  `ValidatedHeaders` decorator instead of `@Headers()` when validating headers with
  `ValiValidPipe`. Same no-sibling-slot caveat as Hapi for success-path warnings — call
  `schema.safeParseAsync()` directly inside the handler if you need them.

## Where to go next

- [API reference: server-adapters](../../api/en/server-adapters.md) — exact types
  (`ValidationSources`, `ValidationOutcome`, `ProblemDetailsOptions`) and per-adapter signatures.
- [Problem Details](./problem-details.md) — the RFC 7807 opt-in shared by all 6.
