import { Schema } from '../core/schema';
import { INVALID, describeReceivedType } from '../core/types';
import { ObjectSchema, UNSAFE_KEYS } from './object';
import { literal } from './literal';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';

type VariantMap = Record<string, ObjectSchema<any>>;

/** Schema for a "tagged union" of object variants: reads `input[discriminatorKey]`, looks up the
 * matching entry in `variants` by that tag, and validates against only that one variant's schema
 * — unlike a plain `union()`, it never tries every member, so it's both faster and gives a precise
 * `invalid_discriminator` error (not a generic `union` error) when the tag itself doesn't match
 * any known variant. Construct via `discriminatedUnion()`, not directly. */
export class DiscriminatedUnionSchema<D extends string, V extends VariantMap> extends Schema<any> {
  constructor(private discriminatorKey: D, private variants: V) {
    super();
    this._hasAsyncFlag = Object.values(variants).some((v) => v._hasAsync);
  }

  _parse(input: unknown, ctx: ParseContext): ParseResult<any> {
    if (typeof input !== 'object' || input === null) {
      ctx.addIssue({ code: 'invalid_type', params: { expected: 'object', received: describeReceivedType(input) } });
      return INVALID;
    }
    const discValue = (input as Record<string, unknown>)[this.discriminatorKey];
    // Guard against __proto__/constructor/prototype resolving to a live prototype-chain member
    // instead of a real variant (which would crash on `.​_parse` not being a function) — see
    // post-ship audit fix 2.
    if (typeof discValue !== 'string' || UNSAFE_KEYS.has(discValue) || !Object.prototype.hasOwnProperty.call(this.variants, discValue)) {
      ctx.addIssue({ code: 'invalid_discriminator', params: { key: this.discriminatorKey, options: Object.keys(this.variants) } });
      return INVALID;
    }
    const variant = this.variants[discValue];
    const result = variant._parse(input, ctx) as ParseResult<any> | Promise<ParseResult<any>>;
    if (result instanceof Promise) {
      return result.then((r) => (r.status === 'invalid' ? INVALID : this.runOwnChecks(r.value, ctx))) as unknown as ParseResult<any>;
    }
    if (result.status === 'invalid') return INVALID;
    // See post-ship audit fix 1 — this schema's own `.refine()`/`.superRefine()` must run too.
    return this.runOwnChecks(result.value, ctx) as unknown as ParseResult<any>;
  }
}

/** Map form: `{ click: Schema, keypress: Schema }` — the discriminator literal is injected automatically. */
export function discriminatedUnion<D extends string, V extends VariantMap>(discriminatorKey: D, variants: V): DiscriminatedUnionSchema<D, V>;
/** Array form: each element is an ObjectSchema that already declares its own `literal(...)` for the discriminator. */
export function discriminatedUnion<D extends string>(discriminatorKey: D, variants: ObjectSchema<any>[]): DiscriminatedUnionSchema<D, VariantMap>;
export function discriminatedUnion(discriminatorKey: string, variants: VariantMap | ObjectSchema<any>[]) {
  if (Array.isArray(variants)) {
    const map: VariantMap = {};
    for (const schema of variants) {
      const tagSchema = (schema as any).shape[discriminatorKey]; // protected cross-instance read, intentional
      map[String(tagSchema.literalValue)] = schema;
    }
    return new DiscriminatedUnionSchema(discriminatorKey, map);
  }
  // Map form: inject literal(key) into each variant's shape so the variant itself also validates the tag.
  const wrapped: VariantMap = {};
  for (const key of Object.keys(variants)) {
    wrapped[key] = (variants[key] as ObjectSchema<any>).extend({ [discriminatorKey]: literal(key) });
  }
  return new DiscriminatedUnionSchema(discriminatorKey, wrapped);
}
