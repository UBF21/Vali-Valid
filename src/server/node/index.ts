import type { IncomingMessage, ServerResponse } from 'node:http';
import { validateSources, toProblemDetails, PROBLEM_DETAILS_CONTENT_TYPE, type ValidationSources, type ValidationOutcome, type ProblemDetailsOptions } from '../core';
import { queryParamsFromSearchParams } from '../../queryparams/index';

/** Default cap on a request body's size — same ballpark as Express's own `json()` body-parser
 * default. Express/Fastify users get this kind of protection for free from their own framework's
 * body parser, sitting in front of `validate()`; this adapter IS the framework, so it has to
 * enforce its own limit or a client could stream an unbounded body into memory before validation
 * ever runs (`readJsonBody()` otherwise has no bound on how large `raw` can grow). */
const DEFAULT_MAX_BODY_BYTES = 1_000_000;

export interface NodeValidationOptions {
  /** Maximum request body size in bytes, checked incrementally as data arrives — exceeding it
   * aborts the request with a 413 response instead of continuing to buffer. Defaults to
   * `DEFAULT_MAX_BODY_BYTES` (1,000,000 bytes). */
  maxBodyBytes?: number;
  /** Wraps the 400 validation-error body in an RFC 7807 Problem Details envelope (`{ type, title,
   * status, detail, errors }`, `Content-Type: application/problem+json`) instead of the plain
   * `{ errors }` shape. `true` uses the defaults; pass an object to override
   * `type`/`title`/`detail`. Does not affect the 413 oversized-body response, which is a
   * transport-level error, not a validation failure. */
  problemDetails?: boolean | ProblemDetailsOptions;
}

class PayloadTooLargeError extends Error {}

/** Resolves/rejects for a fully-buffered body: empty string -> `undefined`, otherwise parsed
 * JSON, or `invalidJsonBody` if it doesn't parse. */
function finishBody(raw: string, resolve: (v: unknown) => void, reject: (e: Error) => void): void {
  if (raw === '') {
    resolve(undefined);
    return;
  }
  try {
    resolve(JSON.parse(raw));
  } catch {
    reject(new Error('invalidJsonBody'));
  }
}

/** Reads and JSON-parses `req`'s body stream, aborting with `PayloadTooLargeError` if it exceeds
 * `maxBodyBytes` before the client finishes sending (checked per-chunk, not after the fact, so an
 * oversized body never gets fully buffered). Rejects (never throws synchronously) on malformed
 * JSON too, letting the caller turn either into a clean error response instead of crashing. */
function readJsonBody(req: IncomingMessage, maxBodyBytes: number): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let raw = '';
    let bytes = 0;
    let settled = false;
    const settle = (fn: () => void) => {
      if (settled) return;
      settled = true;
      fn();
    };
    req.on('data', (chunk: Buffer) => {
      if (settled) return;
      bytes += chunk.length;
      if (bytes > maxBodyBytes) {
        // Deliberately does NOT call req.destroy() — that tears down the underlying socket
        // before the 413 response can be written on it, surfacing as "socket hang up" on the
        // client instead of a clean error response. Settling the promise (and the `settled`
        // guard above) already stops any further accumulation into `raw`; any remaining bytes
        // the client is still sending are simply discarded as they arrive.
        settle(() => reject(new PayloadTooLargeError()));
        return;
      }
      raw += chunk;
    });
    req.on('end', () => settle(() => finishBody(raw, resolve, reject)));
    req.on('error', (err) => settle(() => reject(err)));
  });
}

function sendJson(res: ServerResponse, status: number, body: unknown, contentType = 'application/json'): void {
  res.writeHead(status, { 'Content-Type': contentType });
  res.end(JSON.stringify(body));
}

/**
 * Wraps a raw Node `http` handler with vali-valid validation — the one adapter with no framework
 * underneath it, so it does the minimal amount of request parsing a framework would normally do:
 * reads+JSON-parses the body stream (only if `sources.body` is configured) and parses the query
 * string off `req.url` (only if `sources.query` is configured). Raw Node has no router, so route
 * params can't be extracted here — the returned function's optional 3rd argument accepts them
 * already-extracted from whatever minimal router the caller uses; `http.createServer(wrapped)`
 * alone (no router) simply never passes it.
 *
 * ```ts
 * const server = http.createServer(withValidation({ body: CreateUserDto }, (req, res, validated) => {
 *   res.end(JSON.stringify(validated.body));
 * }));
 * ```
 */
function sendBodyReadError(res: ServerResponse, err: unknown): void {
  if (err instanceof PayloadTooLargeError) {
    sendJson(res, 413, { errors: { body: { '': ['Request body exceeds the maximum allowed size.'] } } });
    return;
  }
  sendJson(res, 400, { errors: { body: { '': ['Invalid JSON body.'] } } });
}

function sendValidationFailure(res: ServerResponse, outcome: Extract<ValidationOutcome, { success: false }>, options?: NodeValidationOptions): void {
  if (options?.problemDetails) {
    sendJson(res, 400, toProblemDetails(outcome.errors, options.problemDetails, outcome.warnings), PROBLEM_DETAILS_CONTENT_TYPE);
  } else {
    sendJson(res, 400, { errors: outcome.errors, ...(outcome.warnings ? { warnings: outcome.warnings } : {}) });
  }
}

export function withValidation(
  sources: ValidationSources,
  handler: (
    req: IncomingMessage,
    res: ServerResponse,
    validated: Record<string, unknown>,
    /** `'warning'`/`'info'`-severity (Severity, v4.6.0) issues from this successful validation,
     * keyed by source then field — absent when there are none. */
    warnings?: Record<string, Record<string, string[]>>,
  ) => void | Promise<void>,
  options?: NodeValidationOptions
) {
  const maxBodyBytes = options?.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES;
  return async function (req: IncomingMessage, res: ServerResponse, params?: unknown): Promise<void> {
    let body: unknown;
    if (sources.body) {
      try {
        body = await readJsonBody(req, maxBodyBytes);
      } catch (err) {
        sendBodyReadError(res, err);
        return;
      }
    }
    const query = sources.query ? queryParamsFromSearchParams(new URL(req.url ?? '/', 'http://localhost').searchParams) : undefined;
    const headers = sources.headers ? req.headers : undefined;
    // Post-review fix (silent-failure-hunter): unlike Express/Fastify/Koa/Hapi, the raw `http`
    // module has no framework-level net to catch a rejected promise from `validateSources()` (an
    // async check that threw for an infrastructure reason, see core.ts) — without this try/catch
    // that rejection was an unhandled promise rejection: the client connection hangs with no
    // response ever sent, and depending on Node's `--unhandled-rejections` setting this can crash
    // the whole process.
    let outcome;
    try {
      outcome = await validateSources(sources, { body, query, params: sources.params ? params : undefined, headers });
    } catch (err) {
      // Post-review fix (silent-failure-hunter, second pass): catching here consumes the
      // exception completely — it does NOT propagate to a process-level `unhandledRejection`/
      // `uncaughtException` handler (a prior version of this comment incorrectly claimed it did).
      // Without logging it somewhere, an infra failure inside a user's async `.refine()` (see
      // core.ts) would become invisible to the operator: the client correctly gets a generic
      // message (the real error may carry infra detail that must not leak to an unauthenticated
      // caller), but nobody could ever diagnose what actually failed. `console.error` is the
      // minimum defensible floor for a zero-runtime-deps library that can't impose a logger.
      console.error('[vali-valid] validateSources() threw during request validation:', err);
      sendJson(res, 500, { error: 'Internal validation error' });
      return;
    }
    if (!outcome.success) {
      sendValidationFailure(res, outcome, options);
      return;
    }
    await handler(req, res, outcome.data, outcome.warnings);
  };
}
