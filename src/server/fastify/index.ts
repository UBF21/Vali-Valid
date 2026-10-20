import { validateSources, type ValidationSources } from '../core';

/** Structural Fastify `FastifyRequest` shape — zero runtime dependency, same reasoning as the
 * Express adapter's `ExpressLikeRequest`. */
export interface FastifyLikeRequest {
  body?: unknown;
  query?: unknown;
  params?: unknown;
  headers?: unknown;
  validated?: Record<string, unknown>;
}

/** Structural Fastify `FastifyReply` shape — `.status()` is Fastify's Express-compatibility
 * alias for `.code()`, kept here so this adapter's call style matches the Express adapter's. */
export interface FastifyLikeReply {
  status(code: number): FastifyLikeReply;
  send(body: unknown): void;
}

/**
 * Fastify `preHandler` hook factory — same source-independence and error-shape contract as
 * `vali-valid/server/express`'s `validate()`. On success, attaches `request.validated` and
 * resolves (letting Fastify continue to the route handler). On failure, sends
 * `reply.status(400).send({ errors })` and resolves WITHOUT calling the route handler (Fastify
 * stops the chain once a `preHandler` has sent a reply).
 *
 * ```ts
 * fastify.post('/users', { preHandler: validate({ body: CreateUserDto }) }, (req, reply) => {
 *   reply.send(req.validated.body);
 * });
 * ```
 */
export function validate(sources: ValidationSources) {
  return async function (request: FastifyLikeRequest, reply: FastifyLikeReply): Promise<void> {
    // Reads only the properties for CONFIGURED sources — see the Express adapter's matching
    // comment for why this matters beyond "discard the unused value afterward."
    const raw: Record<string, unknown> = {};
    if (sources.body) raw.body = request.body;
    if (sources.query) raw.query = request.query;
    if (sources.params) raw.params = request.params;
    if (sources.headers) raw.headers = request.headers;
    const outcome = await validateSources(sources, raw);
    if (!outcome.success) {
      reply.status(400).send({ errors: outcome.errors });
      return;
    }
    request.validated = outcome.data;
  };
}
