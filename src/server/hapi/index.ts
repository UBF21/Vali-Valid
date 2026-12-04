import { validateSources, toProblemDetails, logAndSanitizeServerError, PROBLEM_DETAILS_CONTENT_TYPE, type ValidationSources, type ProblemDetailsOptions } from '../core';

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

/** `.type()` is optional (real Hapi always has it) since it's only called when `problemDetails`
 * is requested. */
export interface HapiLikeResponseObject {
  code(statusCode: number): HapiLikeResponseObject;
  takeover(): HapiLikeResponseObject;
  type?(mimeType: string): HapiLikeResponseObject;
}

/** Structural Hapi `ResponseToolkit` shape — just the one method this adapter needs. */
export interface HapiLikeToolkit {
  response(payload: unknown): HapiLikeResponseObject;
}

/** Options accepted by `validate()`'s returned middleware. */
export interface ValidateOptions {
  /** Wraps the 400 error body in an RFC 7807 Problem Details envelope (`{ type, title, status,
   * detail, errors }`, `Content-Type: application/problem+json`) instead of the plain `{ errors }`
   * shape. `true` uses the defaults; pass an object to override `type`/`title`/`detail`. */
  problemDetails?: boolean | ProblemDetailsOptions;
}

/**
 * Hapi lifecycle method factory, meant for a route's `options.pre` array — the idiomatic Hapi
 * way to run validation ahead of the handler. `sources` — any of `body`/`query`/`params`/
 * `headers` — are validated independently; an unconfigured source is never read off `request`
 * and never appears in the 400 error response. On success, resolves to the parsed/coerced data
 * for every CONFIGURED source, which Hapi assigns to `request.pre.<assign>` per the route's own
 * `pre` entry. On failure, resolves to `h.response({ errors }).code(400).takeover()` (or the RFC
 * 7807 envelope — see `options.problemDetails`) — Hapi's own mechanism for a lifecycle method to
 * short-circuit straight to the response phase.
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
export function validate(sources: ValidationSources, options?: ValidateOptions) {
  return async function (request: HapiLikeRequest, h: HapiLikeToolkit): Promise<unknown> {
    const raw: Record<string, unknown> = {};
    if (sources.body) raw.body = request.payload;
    if (sources.query) raw.query = request.query;
    if (sources.params) raw.params = request.params;
    if (sources.headers) raw.headers = request.headers;
    // Post-review fix (silent-failure-hunter, second pass): Hapi catches a rejected lifecycle
    // method natively and already defaults to a generic message (confirmed empirically) — this
    // explicit catch is defense-in-depth, logging the real error via the shared helper instead
    // of relying on that default behavior holding across versions.
    let outcome;
    try {
      outcome = await validateSources(sources, raw);
    } catch (err) {
      return h.response(logAndSanitizeServerError(err)).code(500).takeover();
    }
    if (!outcome.success) {
      if (options?.problemDetails) {
        const res = h.response(toProblemDetails(outcome.errors, options.problemDetails, outcome.warnings)).code(400);
        res.type?.(PROBLEM_DETAILS_CONTENT_TYPE);
        return res.takeover();
      }
      return h.response({ errors: outcome.errors, ...(outcome.warnings ? { warnings: outcome.warnings } : {}) }).code(400).takeover();
    }
    // Severity (v4.6.0) note: a SUCCESS result's non-blocking `outcome.warnings` (if any) have no
    // sibling slot to ride along in here — Hapi's `pre` mechanism assigns this return value
    // VERBATIM to `request.pre.<assign>`, so changing its shape (e.g. wrapping it in
    // `{ data, warnings }`) would break every existing `request.pre.validated.body`-style
    // consumer. Unlike Express/Fastify/Koa/Node (which attach a separate `req.validated`
    // sibling), there's no equivalent free slot on this adapter's return value. If you need
    // success-path warnings in Hapi, call `vv`'s schema directly inside the handler instead of
    // relying on this `pre` method for that case.
    return outcome.data;
  };
}
