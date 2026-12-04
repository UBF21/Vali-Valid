import { validateSources, toProblemDetails, logAndSanitizeServerError, PROBLEM_DETAILS_CONTENT_TYPE, type ValidationSources, type ProblemDetailsOptions } from '../core';

/** Structural Koa `Context` shape — deliberately NOT imported from the `koa` package (this file
 * has zero runtime dependencies). Koa itself doesn't parse the body (that's `koa-bodyparser`'s
 * job, same assumption the Express adapter makes about `express.json()`), so `request.body` is
 * read the same way `koa-bodyparser` populates it. `.set()` is optional (real Koa always has it)
 * since it's only called when `problemDetails` is requested. */
export interface KoaLikeContext {
  request: { body?: unknown };
  query?: unknown;
  params?: unknown;
  headers?: unknown;
  status: number;
  body: unknown;
  state: Record<string, unknown>;
  set?(field: string, value: string): void;
}

export type KoaNext = () => Promise<void>;

/** Options accepted by `validate()`'s returned middleware. */
export interface ValidateOptions {
  /** Wraps the 400 error body in an RFC 7807 Problem Details envelope (`{ type, title, status,
   * detail, errors }`, `Content-Type: application/problem+json`) instead of the plain `{ errors }`
   * shape. `true` uses the defaults; pass an object to override `type`/`title`/`detail`. */
  problemDetails?: boolean | ProblemDetailsOptions;
}

/**
 * Koa middleware factory. `sources` — any of `body`/`query`/`params`/`headers` — are validated
 * independently; an unconfigured source is never read off `ctx` and never appears in the 400
 * error response. On success, the parsed/coerced data for every CONFIGURED source is attached to
 * `ctx.state.validated` (Koa's own convention for per-request app data — never overwrites
 * `ctx.request.body`/`ctx.query`/`ctx.params` themselves) and `next()` is called. On failure,
 * sets `ctx.status = 400` and `ctx.body = { errors }` (or the RFC 7807 envelope — see
 * `options.problemDetails`), and `next()` is never called.
 *
 * ```ts
 * router.post('/users', validate({ body: CreateUserDto }), (ctx) => {
 *   ctx.body = ctx.state.validated.body;
 * });
 * ```
 */
export function validate(sources: ValidationSources, options?: ValidateOptions) {
  return async function (ctx: KoaLikeContext, next: KoaNext): Promise<void> {
    const raw: Record<string, unknown> = {};
    if (sources.body) raw.body = ctx.request.body;
    if (sources.query) raw.query = ctx.query;
    if (sources.params) raw.params = ctx.params;
    if (sources.headers) raw.headers = ctx.headers;
    // Post-review fix (silent-failure-hunter, second pass): Koa composes async middleware with
    // its own try/catch and already defaults to a generic message on an uncaught rejection
    // (confirmed empirically) — this explicit catch is defense-in-depth, logging the real error
    // via the shared helper instead of relying on that default behavior holding across versions.
    let outcome;
    try {
      outcome = await validateSources(sources, raw);
    } catch (err) {
      ctx.status = 500;
      ctx.body = logAndSanitizeServerError(err);
      return;
    }
    if (!outcome.success) {
      ctx.status = 400;
      if (options?.problemDetails) {
        ctx.set?.('Content-Type', PROBLEM_DETAILS_CONTENT_TYPE);
        ctx.body = toProblemDetails(outcome.errors, options.problemDetails, outcome.warnings);
      } else {
        ctx.body = { errors: outcome.errors, ...(outcome.warnings ? { warnings: outcome.warnings } : {}) };
      }
      return;
    }
    ctx.state.validated = outcome.data;
    if (outcome.warnings) ctx.state.validatedWarnings = outcome.warnings;
    await next();
  };
}
