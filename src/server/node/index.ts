import type { IncomingMessage, ServerResponse } from 'node:http';
import { validateSources, type ValidationSources } from '../core';
import { queryParamsFromSearchParams } from '../../queryparams/index';

/** Reads and JSON-parses `req`'s body stream. Resolves `undefined` for an empty body (no
 * Content-Length / zero bytes) — the configured schema's own required/optional semantics decide
 * whether that's valid. Rejects (never throws synchronously) on malformed JSON, letting the
 * caller turn that into a clean 400 instead of crashing the server. */
function readJsonBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
    });
    req.on('end', () => {
      if (raw === '') {
        resolve(undefined);
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('invalidJsonBody'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json' });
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
export function withValidation(
  sources: ValidationSources,
  handler: (req: IncomingMessage, res: ServerResponse, validated: Record<string, unknown>) => void | Promise<void>
) {
  return async function (req: IncomingMessage, res: ServerResponse, params?: unknown): Promise<void> {
    let body: unknown;
    if (sources.body) {
      try {
        body = await readJsonBody(req);
      } catch {
        sendJson(res, 400, { errors: { body: { '': ['Invalid JSON body.'] } } });
        return;
      }
    }
    const query = sources.query ? queryParamsFromSearchParams(new URL(req.url ?? '/', 'http://localhost').searchParams) : undefined;
    const outcome = await validateSources(sources, { body, query, params, headers: req.headers });
    if (!outcome.success) {
      sendJson(res, 400, { errors: outcome.errors });
      return;
    }
    await handler(req, res, outcome.data);
  };
}
