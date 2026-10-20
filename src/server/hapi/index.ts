import { validateSources, type ValidationSources } from '../core';

/** Structural Hapi `Request` shape — deliberately NOT imported from the `@hapi/hapi` package
 * (this file has zero runtime dependencies). Hapi parses JSON payloads itself (no extra
 * body-parser plugin needed, unlike Express/Koa), so `request.payload` is already the parsed
 * body by the time a route's `pre` method runs. */
export interface HapiLikeRequest {
  payload?: unknown;
  query?: unknown;
  params?: unknown;
  headers?: unknown;
}

export interface HapiLikeResponseObject {
  code(statusCode: number): HapiLikeResponseObject;
  takeover(): HapiLikeResponseObject;
}

/** Structural Hapi `ResponseToolkit` shape — just the one method this adapter needs. */
export interface HapiLikeToolkit {
  response(payload: unknown): HapiLikeResponseObject;
}

/**
 * Hapi lifecycle method factory, meant for a route's `options.pre` array — the idiomatic Hapi
 * way to run validation ahead of the handler. `sources` — any of `body`/`query`/`params`/
 * `headers` — are validated independently; an unconfigured source is never read off `request`
 * and never appears in the 400 error response. On success, resolves to the parsed/coerced data
 * for every CONFIGURED source, which Hapi assigns to `request.pre.<assign>` per the route's own
 * `pre` entry. On failure, resolves to `h.response({ errors }).code(400).takeover()` — Hapi's own
 * mechanism for a lifecycle method to short-circuit straight to the response phase.
 *
 * ```ts
 * server.route({
 *   method: 'POST',
 *   path: '/users',
 *   options: { pre: [{ method: validate({ body: CreateUserDto }), assign: 'validated' }] },
 *   handler: (request) => request.pre.validated.body,
 * });
 * ```
 */
export function validate(sources: ValidationSources) {
  return async function (request: HapiLikeRequest, h: HapiLikeToolkit): Promise<unknown> {
    const raw: Record<string, unknown> = {};
    if (sources.body) raw.body = request.payload;
    if (sources.query) raw.query = request.query;
    if (sources.params) raw.params = request.params;
    if (sources.headers) raw.headers = request.headers;
    const outcome = await validateSources(sources, raw);
    if (!outcome.success) {
      return h.response({ errors: outcome.errors }).code(400).takeover();
    }
    return outcome.data;
  };
}
