import { validateSources, toProblemDetails, logAndSanitizeServerError, PROBLEM_DETAILS_CONTENT_TYPE, type ValidationSources, type ProblemDetailsOptions } from '../core';

/** Structural Fastify `FastifyRequest` shape — zero runtime dependency, same reasoning as the
 * Express adapter's `ExpressLikeRequest`. */
export interface FastifyLikeRequest {
  body?: unknown;
  query?: unknown;
  params?: unknown;
  headers?: unknown;
  validated?: Record<string, unknown>;
  /** `'warning'`/`'info'`-severity (Severity, v4.6.0) issues from a successful validation, keyed
   * by source then field — absent when there are none. */
  validatedWarnings?: Record<string, Record<string, string[]>>;
}

/** Structural Fastify `FastifyReply` shape — `.status()` is Fastify's Express-compatibility
 * alias for `.code()`, kept here so this adapter's call style matches the Express adapter's.
 * `.header()` is optional (real Fastify always has it) since it's only called when
 * `problemDetails` is requested. */
export interface FastifyLikeReply {
  status(code: number): FastifyLikeReply;
  send(body: unknown): void;
  header?(key: string, value: string): FastifyLikeReply;
}

/** Options accepted by `validate()`'s returned middleware. */
export interface ValidateOptions {
  /** Wraps the 400 error body in an RFC 7807 Problem Details envelope (`{ type, title, status,
   * detail, errors }`, `Content-Type: application/problem+json`) instead of the plain `{ errors }`
   * shape. `true` uses the defaults; pass an object to override `type`/`title`/`detail`. */
  problemDetails?: boolean | ProblemDetailsOptions;
}

/**
 * Fastify `preHandler` hook factory — same source-independence and error-shape contract as
 * `vali-valid/server/express`'s `validate()`. On success, attaches `request.validated` and
 * resolves (letting Fastify continue to the route handler). On failure, sends
 * `reply.status(400).send({ errors })` (or the RFC 7807 envelope — see `options.problemDetails`)
 * and resolves WITHOUT calling the route handler (Fastify stops the chain once a `preHandler` has
 * sent a reply).
 *
 * ```ts
 * fastify.post('/users', { preHandler: validate({ body: CreateUserDto }) }, (req, reply) => {
 *   reply.send(req.validated.body);
 * });
 * ```
 */
export function validate(sources: ValidationSources, options?: ValidateOptions) {
  return async function (request: FastifyLikeRequest, reply: FastifyLikeReply): Promise<void> {
    // Reads only the properties for CONFIGURED sources — see the Express adapter's matching
    // comment for why this matters beyond "discard the unused value afterward."
    const raw: Record<string, unknown> = {};
    if (sources.body) raw.body = request.body;
    if (sources.query) raw.query = request.query;
    if (sources.params) raw.params = request.params;
    if (sources.headers) raw.headers = request.headers;
    // Post-review fix (silent-failure-hunter, second pass): Fastify IS async-native (a rejection
    // here would otherwise reach Fastify's own error handler without hanging), but its DEFAULT
    // error handler serializes the thrown error's message straight into the response body
    // UNCONDITIONALLY (confirmed empirically, regardless of NODE_ENV) — responding directly with
    // the same sanitized shape the raw Node adapter uses avoids depending on that default.
    let outcome;
    try {
      outcome = await validateSources(sources, raw);
    } catch (err) {
      reply.status(500).send(logAndSanitizeServerError(err));
      return;
    }
    if (!outcome.success) {
      if (options?.problemDetails) {
        reply.header?.('Content-Type', PROBLEM_DETAILS_CONTENT_TYPE);
        reply.status(400).send(toProblemDetails(outcome.errors, options.problemDetails, outcome.warnings));
      } else {
        reply.status(400).send({ errors: outcome.errors, ...(outcome.warnings ? { warnings: outcome.warnings } : {}) });
      }
      return;
    }
    request.validated = outcome.data;
    if (outcome.warnings) request.validatedWarnings = outcome.warnings;
  };
}
