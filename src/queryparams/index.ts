import { Schema } from '../core/schema';
import { INVALID } from '../core/types';
import { object, ObjectSchema, type Shape } from '../schemas/object';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';

/** The shape every query-string parsing layer (raw `URLSearchParams`, Express's `req.query`,
 * Node's `url.parse(...).query`) ultimately boils down to: every value is a string, OR an array
 * of strings when the same key appeared more than once. */
export type RawQueryValue = string | string[] | undefined;
export type RawQuery = Record<string, RawQueryValue>;

/** How to resolve a scalar (non-`array()`) field fed more than one value for the same query key
 * (e.g. `?sort=asc&sort=desc`). `array()`-typed fields are never affected by this — they always
 * receive every value, regardless of strategy.
 * - `'last'` (default): takes the last value — the common HTTP/Express convention.
 * - `'first'`: takes the first value.
 * - `'all'`: refuses to collapse — passes every coerced value through as an array, which a
 *   scalar field's own type check then correctly rejects. Use this when receiving more than one
 *   value for a scalar param should be a hard validation error instead of silently picked. */
export type RepeatedKeyStrategy = 'last' | 'first' | 'all';

/** Options accepted by `queryParams()`/`queryParamsFromSearchParams()`. */
export interface QueryParamsOptions {
  /** See `RepeatedKeyStrategy`'s doc — defaults to `'last'`. */
  repeatedKeyStrategy?: RepeatedKeyStrategy;
}

/** Follows the `.inner`/`.item` chain every modifier (`optional`/`nullable`/`nullish`/`default`/
 * `catch`) and `ArraySchema` expose publicly, to find the real leaf schema a query value should
 * be coerced toward — e.g. `number().optional()` or `string().array().default([])` must still
 * resolve to "coerce toward number" / "expects an array" respectively. */
function unwrap(schema: unknown): { leaf: unknown; isArray: boolean } {
  let current = schema as { inner?: unknown; item?: unknown } | undefined;
  while (current && typeof current === 'object' && 'inner' in current && current.inner) {
    current = current.inner as typeof current;
  }
  if (current && typeof current === 'object' && 'item' in current && current.item) {
    return { leaf: current.item, isArray: true };
  }
  return { leaf: current, isArray: false };
}

type CoerceOutcome = { ok: true; value: unknown } | { ok: false; expected: string };

function coerceNumberString(raw: string): CoerceOutcome {
  if (raw === '') return { ok: false, expected: 'number' };
  const n = Number(raw);
  return Number.isNaN(n) ? { ok: false, expected: 'number' } : { ok: true, value: n };
}

function coerceBooleanString(raw: string): CoerceOutcome {
  if (raw === 'true' || raw === '1') return { ok: true, value: true };
  if (raw === 'false' || raw === '0') return { ok: true, value: false };
  return { ok: false, expected: 'boolean (true/false/1/0)' };
}

function coerceDateString(raw: string): CoerceOutcome {
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? { ok: false, expected: 'date' } : { ok: true, value: d };
}

// `instanceof` can't be used here: `queryParams()` is published as its own bundled subpath
// (`vali-valid/queryparams`), separate from the main `vali-valid` entry that `number()`/
// `boolean()`/`date()` are typically imported from. Each published bundle carries its OWN copy
// of these classes (tsup builds every entry independently), so `leaf instanceof NumberSchema`
// silently returns false for a `leaf` built from a DIFFERENT bundle's `NumberSchema` — coercion
// would then quietly never run instead of throwing, the worst kind of cross-bundle bug. A
// constructor-name check survives the bundle boundary (the class is still named `NumberSchema`
// wherever it was built) — same convention this codebase already uses for detecting an async
// function via `fn.constructor.name === 'AsyncFunction'` in `core/schema.ts`'s `.refine()`.
function leafIsInstanceOf(leaf: unknown, className: string): boolean {
  return typeof leaf === 'object' && leaf !== null && leaf.constructor?.name === className;
}

/** Coerces a single raw query string toward `leaf`'s declared type — number/boolean/Date — or
 * passes it through unchanged for anything else (including `string()` itself, and any already-
 * `coerce` schema, which already knows how to coerce a string on its own). */
function coerceScalar(raw: string, leaf: unknown): CoerceOutcome {
  if (leafIsInstanceOf(leaf, 'NumberSchema') || leafIsInstanceOf(leaf, 'CoerceNumberSchema')) return coerceNumberString(raw);
  if (leafIsInstanceOf(leaf, 'BooleanSchema')) return coerceBooleanString(raw);
  if (leafIsInstanceOf(leaf, 'DateSchema') || leafIsInstanceOf(leaf, 'CoerceDateSchema')) return coerceDateString(raw);
  return { ok: true, value: raw };
}

function resolveMultiplicity(coerced: unknown[], isArray: boolean, strategy: RepeatedKeyStrategy): unknown {
  if (isArray || strategy === 'all') return coerced;
  return strategy === 'first' ? coerced[0] : coerced[coerced.length - 1];
}

/** Per-field wrapper: coerces the raw query value(s) toward `fieldSchema`'s leaf type, reports a
 * dedicated `invalidQueryParam` issue (naming the param and the expected type) when a value
 * doesn't actually look like that type, resolves scalar-vs-repeated-key multiplicity per
 * `strategy`, then delegates to `fieldSchema._parse()` for the real validation (so `.optional()`/
 * `.default()`/`.refine()`/etc. on the field all keep working unchanged). Needs direct `ctx`
 * access for the custom issue, which is why this is a bespoke `Schema` subclass rather than a
 * `preprocess()` wrapper (whose callback has no `ctx` parameter). */
class QueryFieldSchema<O> extends Schema<O, unknown> {
  constructor(
    private fieldSchema: Schema<O, any>,
    private leaf: unknown,
    private isArray: boolean,
    private strategy: RepeatedKeyStrategy
  ) {
    super();
    this._hasAsyncFlag = fieldSchema._hasAsync;
  }

  // Declared return type stays sync-only (`ParseResult<O>`) even though `fieldSchema._parse()`
  // may actually return a Promise for an async field — same "lie about the type, cast at the
  // return site" convention every schema in this codebase follows (see string.ts's `_parse()`
  // comment); `parseAsync()`/`safeParseAsync()` already await it regardless.
  _parse(input: unknown, ctx: ParseContext): ParseResult<O> {
    if (input === undefined) {
      return this.fieldSchema._parse(undefined, ctx) as unknown as ParseResult<O>;
    }
    const values = Array.isArray(input) ? input : [input];
    const coerced: unknown[] = [];
    for (const raw of values) {
      const outcome = coerceScalar(raw as string, this.leaf);
      if (!outcome.ok) {
        const paramName = ctx.path[ctx.path.length - 1];
        ctx.addIssue({ code: 'invalidQueryParam', message: `Query parameter "${paramName}" must be a valid ${outcome.expected}.` });
        return INVALID as ParseResult<O>;
      }
      coerced.push(outcome.value);
    }
    const resolved = resolveMultiplicity(coerced, this.isArray, this.strategy);
    return this.fieldSchema._parse(resolved, ctx) as unknown as ParseResult<O>;
  }
}

/**
 * Builds an `ObjectSchema` for validating a raw query-string object (`Record<string, string |
 * string[] | undefined>`, e.g. `URLSearchParams`-derived or a framework's `req.query`) against
 * `shape`, with implicit coercion per field — `number()`/`boolean()`/`date()` fields are coerced
 * from their raw string form automatically, with NO need to write `vv.coerce.number()` yourself
 * (though an explicit `coerce.*` schema still works unchanged). A value that doesn't actually
 * look like the declared type fails with a dedicated `invalidQueryParam` issue naming the param
 * and the expected type, instead of the inner schema's generic type error. A single occurrence of
 * an `array()`-typed key is wrapped into a one-element array; a scalar field fed a repeated key is
 * resolved per `options.repeatedKeyStrategy` (default `'last'`). Returns a real `ObjectSchema`, so
 * `.strict()`, `.refine()`, `.safeParseAsync()`, etc. all chain normally afterward.
 *
 * ```ts
 * const Search = queryParams({
 *   page: number().int().default(1),
 *   tags: string().array().optional(),
 * });
 * Search.safeParse(queryParamsFromSearchParams(new URLSearchParams(location.search)));
 * ```
 */
export function queryParams<S extends Shape>(shape: S, options?: QueryParamsOptions): ObjectSchema<S> {
  const strategy = options?.repeatedKeyStrategy ?? 'last';
  const wrapped: Shape = {};
  for (const key of Object.keys(shape)) {
    const fieldSchema = shape[key];
    const { leaf, isArray } = unwrap(fieldSchema);
    wrapped[key] = new QueryFieldSchema(fieldSchema, leaf, isArray, strategy);
  }
  return object(wrapped) as unknown as ObjectSchema<S>;
}

/** Converts a real `URLSearchParams` into the raw `Record<string, string | string[]>` shape
 * `queryParams()` expects — a key that appears more than once becomes a string array (via
 * `getAll()`), everything else stays a plain string. */
export function queryParamsFromSearchParams(usp: URLSearchParams): RawQuery {
  const out: RawQuery = {};
  for (const key of usp.keys()) {
    if (key in out) continue; // getAll() below already captures every occurrence of this key
    const all = usp.getAll(key);
    out[key] = all.length > 1 ? all : all[0];
  }
  return out;
}
