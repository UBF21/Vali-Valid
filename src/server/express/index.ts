import { validateSources, type ValidationSources } from '../core';

/** Structural Express `Request` shape — deliberately NOT imported from the `express` package
 * (this file has zero runtime dependencies). Matches the real Express `Request` object's shape
 * for the 4 properties this adapter touches. */
export interface ExpressLikeRequest {
  body?: unknown;
  query?: unknown;
  params?: unknown;
  headers?: unknown;
  validated?: Record<string, unknown>;
}

/** Structural Express `Response` shape — same zero-dependency reasoning as `ExpressLikeRequest`. */
export interface ExpressLikeResponse {
  status(code: number): { json(body: unknown): void };
}

export type NextFunction = (err?: unknown) => void;

/**
 * Express middleware factory. `sources` — any of `body`/`query`/`params`/`headers` — are
 * validated independently; an unconfigured source is never read from `req` and never appears in
 * the 400 error response. On success, the parsed/coerced data for every CONFIGURED source is
 * attached to `req.validated` (never overwrites `req.body`/`req.query`/`req.params` themselves)
 * and `next()` is called. On failure, responds `res.status(400).json({ errors })` and `next()` is
 * never called.
 *
 * ```ts
 * app.post('/users', validate({ body: CreateUserDto }), (req, res) => {
 *   res.json(req.validated.body);
 * });
 * ```
 */
export function validate(sources: ValidationSources) {
  return async function (req: ExpressLikeRequest, res: ExpressLikeResponse, next: NextFunction): Promise<void> {
    // Reads only the properties for CONFIGURED sources — an unconfigured source is never
    // accessed on `req` at all, not just discarded after reading (see round-9-style stress
    // testing: "never touched" should hold even for a req whose unconfigured getters throw).
    const raw: Record<string, unknown> = {};
    if (sources.body) raw.body = req.body;
    if (sources.query) raw.query = req.query;
    if (sources.params) raw.params = req.params;
    if (sources.headers) raw.headers = req.headers;
    const outcome = await validateSources(sources, raw);
    if (!outcome.success) {
      res.status(400).json({ errors: outcome.errors });
      return;
    }
    req.validated = outcome.data;
    next();
  };
}
