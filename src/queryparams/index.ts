import { object, ObjectSchema, type Shape } from '../schemas/object';
import { preprocess } from '../modifiers/preprocess';
import { NumberSchema } from '../schemas/number';
import { BooleanSchema } from '../schemas/boolean';
import { DateSchema } from '../schemas/date';

/** The shape every query-string parsing layer (raw `URLSearchParams`, Express's `req.query`,
 * Node's `url.parse(...).query`) ultimately boils down to: every value is a string, OR an array
 * of strings when the same key appeared more than once. */
export type RawQueryValue = string | string[] | undefined;
export type RawQuery = Record<string, RawQueryValue>;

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

function coerceNumberString(raw: string): unknown {
  if (raw === '') return raw;
  const n = Number(raw);
  return Number.isNaN(n) ? raw : n;
}

function coerceBooleanString(raw: string): unknown {
  if (raw === 'true' || raw === '1') return true;
  if (raw === 'false' || raw === '0') return false;
  return raw;
}

function coerceDateString(raw: string): unknown {
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? raw : d;
}

/** Coerces a single raw query string toward `leaf`'s declared type — number/boolean/Date — or
 * leaves it as a string for anything else (including `string()` itself, and any already-`coerce`
 * schema, which already knows how to coerce a string on its own). An input that doesn't actually
 * look like the target type is left AS A STRING rather than forced (e.g. `Number('abc')` is never
 * silently handed through as `NaN`) — the field's own type-check then reports a clean
 * `invalid_type`/coercion error instead of a confusing downstream failure. */
function coerceScalar(raw: string, leaf: unknown): unknown {
  if (leaf instanceof NumberSchema) return coerceNumberString(raw);
  if (leaf instanceof BooleanSchema) return coerceBooleanString(raw);
  if (leaf instanceof DateSchema) return coerceDateString(raw);
  return raw;
}

function normalizeField(raw: RawQueryValue, fieldSchema: unknown): unknown {
  if (raw === undefined) return undefined;
  const { leaf, isArray } = unwrap(fieldSchema);
  const values = Array.isArray(raw) ? raw : [raw];
  const coerced = values.map((v) => coerceScalar(v, leaf));
  if (isArray) return coerced;
  // A scalar field fed multiple values (the same query key repeated) takes the LAST one — the
  // common HTTP/Express convention.
  // ponytail: last-wins is the simplest correct default; add a `.firstWins()`/collect-all escape
  // hatch here if a real caller needs different repeated-key semantics.
  return coerced[coerced.length - 1];
}

/**
 * Builds an `ObjectSchema` for validating a raw query-string object (`Record<string, string |
 * string[] | undefined>`, e.g. `URLSearchParams`-derived or a framework's `req.query`) against
 * `shape`, with implicit coercion per field — `number()`/`boolean()`/`date()` fields are coerced
 * from their raw string form automatically, with NO need to write `vv.coerce.number()` yourself
 * (though an explicit `coerce.*` schema still works unchanged). A single occurrence of a
 * repeated-capable key (`tags: string().array()`) is wrapped into a one-element array; a scalar
 * field fed multiple values takes the last one. Returns a real `ObjectSchema`, so `.strict()`,
 * `.refine()`, `.safeParseAsync()`, etc. all chain normally afterward.
 *
 * ```ts
 * const Search = queryParams({
 *   page: number().int().default(1),
 *   tags: string().array().optional(),
 * });
 * Search.safeParse(queryParamsFromSearchParams(new URLSearchParams(location.search)));
 * ```
 */
export function queryParams<S extends Shape>(shape: S): ObjectSchema<S> {
  const wrapped: Shape = {};
  for (const key of Object.keys(shape)) {
    const fieldSchema = shape[key];
    wrapped[key] = preprocess((input) => normalizeField(input as RawQueryValue, fieldSchema), fieldSchema);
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
