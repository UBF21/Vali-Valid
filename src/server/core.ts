import type { AnySchema } from '../core/schema';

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

export type ValidationOutcome =
  | { success: true; data: Record<string, unknown> }
  | { success: false; errors: Record<string, Record<string, string[]>> };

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
  const settled = await Promise.all(
    keys.map(async (key) => {
      const schema = sources[key] as AnySchema;
      const result = await schema.safeParseAsync(raw[key]);
      return { key, result };
    })
  );

  const data: Record<string, unknown> = {};
  const errors: Record<string, Record<string, string[]>> = {};
  for (const { key, result } of settled) {
    if (result.success) data[key] = result.data;
    else errors[key] = result.error.flatten();
  }

  if (Object.keys(errors).length > 0) return { success: false, errors };
  return { success: true, data };
}
