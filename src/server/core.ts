import type { AnySchema } from '../core/schema';
import { flattenIssues } from '../core/error';

/** The 4 request sources a backend endpoint can validate. Every field is optional — a field left
 * unset means that source is never touched: not read, not validated, never appears in the
 * returned `errors`, regardless of what the matching `RawSources` value contains. */
export interface ValidationSources {
  body?: AnySchema;
  query?: AnySchema;
  params?: AnySchema;
  headers?: AnySchema;
}

/** The raw, not-yet-validated value for each of the 4 sources, as each framework adapter reads
 * them off its own request object. */
export interface RawSources {
  body?: unknown;
  query?: unknown;
  params?: unknown;
  headers?: unknown;
}

/** `'warning'`/`'info'`-severity issues (Severity, v4.6.0), grouped the same way as `errors` —
 * keyed by source, then by field. Present only when at least one source produced a non-blocking
 * issue; absent (not an empty object) otherwise, same "absent means none" convention used
 * elsewhere in this codebase. */
export type ValidationOutcome =
  | { success: true; data: Record<string, unknown>; warnings?: Record<string, Record<string, string[]>> }
  | { success: false; errors: Record<string, Record<string, string[]>>; warnings?: Record<string, Record<string, string[]>> };

/** Opt-in extra fields for `toProblemDetails()`'s RFC 7807 envelope — all optional, with
 * reasonable defaults so `{ problemDetails: true }` alone is enough to opt in. */
export interface ProblemDetailsOptions {
  type?: string;
  title?: string;
  detail?: string;
}

/** Content-Type a caller should send alongside `toProblemDetails()`'s body — exported so every
 * adapter sets the exact same value instead of each hand-typing the string. */
export const PROBLEM_DETAILS_CONTENT_TYPE = 'application/problem+json';

/** Wraps a `ValidationSources` failure's `errors` in an RFC 7807 ("Problem Details for HTTP
 * APIs") envelope: `{ type, title, status, detail, errors }`. `errors` rides along as an
 * extension member — RFC 7807 explicitly allows additional members beyond the 5 standard ones —
 * so a consumer already reading the plain `{ errors }` shape keeps working unchanged; this is
 * purely additive wrapping, opted into per-call via each adapter's `problemDetails` option. */
export function toProblemDetails(
  errors: Record<string, Record<string, string[]>>,
  options?: ProblemDetailsOptions | boolean,
  warnings?: Record<string, Record<string, string[]>>,
) {
  const opts = typeof options === 'object' ? options : undefined;
  return {
    type: opts?.type ?? 'about:blank',
    title: opts?.title ?? 'Validation Failed',
    status: 400,
    detail: opts?.detail ?? 'One or more fields failed validation.',
    errors,
    ...(warnings ? { warnings } : {}),
  };
}

/** Validates every source present in `sources` (and only those) against the matching value in
 * `raw`, in parallel. Each failing source's errors are shaped via `ValiValidError.flatten()` —
 * the same `Record<string, string[]>` shape `FormController.flatten()` already uses — keyed by
 * source name (`'body'`/`'query'`/`'params'`/`'headers'`). A source with no schema configured is
 * never read from `raw` and never appears in the result either way. */
export async function validateSources(sources: ValidationSources, raw: RawSources): Promise<ValidationOutcome> {
  // A caller passing `{ body: condition ? schema : undefined }` creates an own property whose
  // VALUE is undefined — Object.keys() still reports it, unlike an omitted key. Filtering it out
  // here keeps "explicitly undefined" behaviorally identical to "omitted", instead of crashing on
  // `undefined.safeParseAsync`.
  const keys = (Object.keys(sources) as Array<keyof ValidationSources>).filter((key) => sources[key] != null);
  // Post-review fix (silent-failure-hunter): `safeParseAsync()` is documented to never throw on
  // a validation FAILURE, but an async `.refine()`/`.superRefine()` check doing real I/O (a DB
  // lookup, an external API call) can legitimately throw/reject for an infrastructure reason
  // unrelated to the data's validity — that exception is deliberately NOT swallowed into a generic
  // invalid result (it would hide a real outage behind a misleading "validation failed" message).
  // Previously nothing here caught that rejection at all: it propagated out of `validateSources()`
  // with zero context about which source/schema threw, and in the raw Node adapter (no framework
  // error-handling net) that became an unhandled rejection — the request hangs with no response
  // ever sent. Catching here and rethrowing with context lets every adapter's own error path
  // (Express/Fastify/Koa/Hapi's framework-level handler, or the Node adapter's explicit catch)
  // see a clear, attributable error instead of a bare rejection.
  let settled: Array<{ key: keyof ValidationSources; result: Awaited<ReturnType<AnySchema['safeParseAsync']>> }>;
  try {
    settled = await Promise.all(
      keys.map(async (key) => {
        const schema = sources[key] as AnySchema;
        const result = await schema.safeParseAsync(raw[key]);
        return { key, result };
      })
    );
  } catch (e) {
    const cause = e instanceof Error ? e : new Error(String(e));
    const wrapped = new Error(`[vali-valid] An async check threw while validating request sources: ${cause.message}`);
    (wrapped as Error & { cause?: unknown }).cause = cause;
    throw wrapped;
  }

  const data: Record<string, unknown> = {};
  const errors: Record<string, Record<string, string[]>> = {};
  const warnings: Record<string, Record<string, string[]>> = {};
  for (const { key, result } of settled) {
    if (result.success) {
      data[key] = result.data;
      if (result.warnings?.length) warnings[key] = flattenIssues(result.warnings);
    } else {
      errors[key] = result.error.flatten();
      const w = result.error.flattenWarnings();
      if (Object.keys(w).length > 0) warnings[key] = w;
    }
  }

  const warningsField = Object.keys(warnings).length > 0 ? { warnings } : {};
  if (Object.keys(errors).length > 0) return { success: false, errors, ...warningsField };
  return { success: true, data, ...warningsField };
}

/** Logs `err` (the real detail — may carry infra detail like a DB host, an internal message)
 * and returns the fixed, generic message every adapter sends to an HTTP caller instead — see
 * `validateSources()`'s doc above for why that exception isn't swallowed into a validation
 * failure in the first place. `console.error` is the floor for a zero-runtime-deps library that
 * can't impose a logger; every adapter calls this from its OWN catch so the sanitized message is
 * actually what reaches the client, instead of trusting each framework's default error handler
 * (several of which — confirmed empirically — serialize the raw error message/stack to the
 * response by default: Fastify unconditionally, Express unless `NODE_ENV=production` AND a
 * custom error middleware is registered). */
export function logAndSanitizeServerError(err: unknown): { error: string } {
  console.error('[vali-valid] validateSources() threw during request validation:', err);
  return { error: 'Internal validation error' };
}
