import { validateSources, toProblemDetails, logAndSanitizeServerError, PROBLEM_DETAILS_CONTENT_TYPE, type ValidationSources, type ProblemDetailsOptions } from '../core';

/** Structural Express `Request` shape — deliberately NOT imported from the `express` package
 * (this file has zero runtime dependencies). Matches the real Express `Request` object's shape
 * for the 4 properties this adapter touches. */
export interface ExpressLikeRequest {
  body?: unknown;
  query?: unknown;
  params?: unknown;
  headers?: unknown;
  validated?: Record<string, unknown>;
  /** `'warning'`/`'info'`-severity (Severity, v4.6.0) issues from a successful validation, keyed
   * by source then field — absent when there are none. */
  validatedWarnings?: Record<string, Record<string, string[]>>;
}

/** Structural Express `Response` shape — same zero-dependency reasoning as `ExpressLikeRequest`.
 * `.set()` is optional (real Express always has it) since it's only called when `problemDetails`
 * is requested — a minimal test double that never opts into that option need not implement it. */
export interface ExpressLikeResponse {
  status(code: number): { json(body: unknown): void };
  set?(field: string, value: string): unknown;
}

/** Structural Express `next` callback — same zero-dependency reasoning as `ExpressLikeRequest`. */
export type NextFunction = (err?: unknown) => void;

/** Options accepted by `validate()`'s returned middleware. */
export interface ValidateOptions {
  /** Wraps the 400 error body in an RFC 7807 Problem Details envelope (`{ type, title, status,
   * detail, errors }`, `Content-Type: application/problem+json`) instead of the plain `{ errors }`
   * shape. `true` uses the defaults; pass an object to override `type`/`title`/`detail`. */
  problemDetails?: boolean | ProblemDetailsOptions;
}

/**
 * Express middleware factory. `sources` — any of `body`/`query`/`params`/`headers` — are
 * validated independently; an unconfigured source is never read from `req` and never appears in
 * the 400 error response. On success, the parsed/coerced data for every CONFIGURED source is
 * attached to `req.validated` (never overwrites `req.body`/`req.query`/`req.params` themselves)
 * and `next()` is called. On failure, responds `res.status(400).json({ errors })` (or the RFC
 * 7807 envelope — see `options.problemDetails`) and `next()` is never called.
 *
 * ```ts
 * app.post('/users', validate({ body: CreateUserDto }), (req, res) => {
 *   res.json(req.validated.body);
 * });
 * ```
 */
export function validate(sources: ValidationSources, options?: ValidateOptions) {
  return async function (req: ExpressLikeRequest, res: ExpressLikeResponse, next: NextFunction): Promise<void> {
    // Reads only the properties for CONFIGURED sources — an unconfigured source is never
    // accessed on `req` at all, not just discarded after reading (see round-9-style stress
    // testing: "never touched" should hold even for a req whose unconfigured getters throw).
    const raw: Record<string, unknown> = {};
    if (sources.body) raw.body = req.body;
    if (sources.query) raw.query = req.query;
    if (sources.params) raw.params = req.params;
    if (sources.headers) raw.headers = req.headers;
    // Post-review fix (silent-failure-hunter, 2 passes): Express 4.x (still the dominant major
    // in production) does NOT auto-forward an async middleware's rejection to `next(err)` — that
    // only became native in Express 5. Without this try/catch, an async `.refine()` that throws
    // for an infrastructure reason (see core.ts) would be an unhandled rejection on Express <5.
    // A first version of this fix called `next(err)` — correct for NOT hanging, but confirmed
    // empirically to still leak the real error: Express's own DEFAULT error handler serializes
    // the thrown error's message/stack into the response body unless `NODE_ENV=production` AND
    // the app registers its own error middleware — neither of which this library can assume.
    // Responding directly with the same sanitized shape the raw Node adapter uses sidesteps
    // Express's default handler entirely, so the safe behavior doesn't depend on the consuming
    // app's configuration.
    let outcome;
    try {
      outcome = await validateSources(sources, raw);
    } catch (err) {
      res.status(500).json(logAndSanitizeServerError(err));
      return;
    }
    if (!outcome.success) {
      if (options?.problemDetails) {
        res.set?.('Content-Type', PROBLEM_DETAILS_CONTENT_TYPE);
        res.status(400).json(toProblemDetails(outcome.errors, options.problemDetails, outcome.warnings));
      } else {
        res.status(400).json({ errors: outcome.errors, ...(outcome.warnings ? { warnings: outcome.warnings } : {}) });
      }
      return;
    }
    req.validated = outcome.data;
    if (outcome.warnings) req.validatedWarnings = outcome.warnings;
    next();
  };
}
