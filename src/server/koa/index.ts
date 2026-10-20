import { validateSources, type ValidationSources } from '../core';

/** Structural Koa `Context` shape — deliberately NOT imported from the `koa` package (this file
 * has zero runtime dependencies). Koa itself doesn't parse the body (that's `koa-bodyparser`'s
 * job, same assumption the Express adapter makes about `express.json()`), so `request.body` is
 * read the same way `koa-bodyparser` populates it. */
export interface KoaLikeContext {
  request: { body?: unknown };
  query?: unknown;
  params?: unknown;
  headers?: unknown;
  status: number;
  body: unknown;
  state: Record<string, unknown>;
}

export type KoaNext = () => Promise<void>;

/**
 * Koa middleware factory. `sources` — any of `body`/`query`/`params`/`headers` — are validated
 * independently; an unconfigured source is never read off `ctx` and never appears in the 400
 * error response. On success, the parsed/coerced data for every CONFIGURED source is attached to
 * `ctx.state.validated` (Koa's own convention for per-request app data — never overwrites
 * `ctx.request.body`/`ctx.query`/`ctx.params` themselves) and `next()` is called. On failure,
 * sets `ctx.status = 400` and `ctx.body = { errors }`, and `next()` is never called.
 *
 * ```ts
 * router.post('/users', validate({ body: CreateUserDto }), (ctx) => {
 *   ctx.body = ctx.state.validated.body;
 * });
 * ```
 */
export function validate(sources: ValidationSources) {
  return async function (ctx: KoaLikeContext, next: KoaNext): Promise<void> {
    const raw: Record<string, unknown> = {};
    if (sources.body) raw.body = ctx.request.body;
    if (sources.query) raw.query = ctx.query;
    if (sources.params) raw.params = ctx.params;
    if (sources.headers) raw.headers = ctx.headers;
    const outcome = await validateSources(sources, raw);
    if (!outcome.success) {
      ctx.status = 400;
      ctx.body = { errors: outcome.errors };
      return;
    }
    ctx.state.validated = outcome.data;
    await next();
  };
}
