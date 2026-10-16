import { Schema } from '../core/schema';
import { INVALID, describeReceivedType } from '../core/types';
import { ObjectSchema } from './object';
import { literal } from './literal';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';

type VariantMap = Record<string, ObjectSchema<any>>;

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
    const variant = this.variants[discValue as string];
    if (!variant) {
      ctx.addIssue({ code: 'invalid_discriminator', params: { key: this.discriminatorKey, options: Object.keys(this.variants) } });
      return INVALID;
    }
    return variant._parse(input, ctx) as ParseResult<any>;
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
