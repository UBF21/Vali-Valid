import type { AnySchema } from '../core/schema';
import { ObjectSchema } from '../schemas/object';
import { TupleSchema } from '../schemas/tuple';
import { RecordSchema } from '../schemas/record';
import { SetSchema } from '../schemas/set';
import { MapSchema } from '../schemas/map';
import { DiscriminatedUnionSchema } from '../schemas/discriminated-union';
import { applyMeta, notRepresentable, isOptionalLike } from './checks';
import type { ConvertCtx, Fragment } from './checks';

type Convert = (schema: AnySchema, ctx: ConvertCtx) => Fragment;

function objectFragment(schema: ObjectSchema<any>, ctx: ConvertCtx, convert: Convert): Fragment {
  const properties: Fragment = {};
  const required: string[] = [];
  for (const [key, field] of Object.entries(schema.shape)) {
    properties[key] = convert(field as AnySchema, ctx);
    if (!isOptionalLike(field as AnySchema)) required.push(key);
  }
  const fragment: Fragment = { type: 'object', properties };
  if (required.length > 0) fragment.required = required;
  if (schema.catchallSchema) fragment.additionalProperties = convert(schema.catchallSchema, ctx);
  else if (schema.unknownKeysMode === 'strict') fragment.additionalProperties = false;
  else if (schema.unknownKeysMode === 'passthrough') fragment.additionalProperties = true;
  // 'strip' (default), no catchall: left unset — JSON Schema's default `additionalProperties` is
  // permissive, matching "strip only drops unknown keys from the parsed OUTPUT, it doesn't forbid
  // them on the wire".
  applyMeta(schema, fragment);
  return fragment;
}

function discriminatedUnionFragment(schema: DiscriminatedUnionSchema<any, any>, ctx: ConvertCtx, convert: Convert): Fragment {
  const variants = Object.values(schema.variants) as AnySchema[];
  const fragment: Fragment = { oneOf: variants.map((v) => convert(v, ctx)) };
  if (ctx.dialect === 'openapi-3') fragment.discriminator = { propertyName: schema.discriminatorKey };
  return fragment;
}

function tupleFragment(schema: TupleSchema<any>, ctx: ConvertCtx, convert: Convert): Fragment {
  const fragment: Fragment = { type: 'array', items: schema.items.map((i: AnySchema) => convert(i, ctx)) };
  fragment.additionalItems = schema.rest ? convert(schema.rest, ctx) : false;
  return fragment;
}

function recordFragment(schema: RecordSchema<any, any>, ctx: ConvertCtx, convert: Convert): Fragment {
  return {
    type: 'object',
    propertyNames: convert(schema.keySchema, ctx),
    additionalProperties: convert(schema.valueSchema, ctx),
  };
}

function mapFragment(schema: MapSchema<any, any>, ctx: ConvertCtx, convert: Convert): Fragment {
  return notRepresentable('map', {
    type: 'array',
    items: {
      type: 'array',
      items: [convert(schema.keySchema, ctx), convert(schema.valueSchema, ctx)],
      minItems: 2,
      maxItems: 2,
    },
  });
}

const CONTAINER_MATCHERS: Array<(schema: AnySchema, ctx: ConvertCtx, convert: Convert) => Fragment | undefined> = [
  (s, ctx, c) => (s instanceof ObjectSchema ? objectFragment(s, ctx, c) : undefined),
  (s, ctx, c) => (s instanceof DiscriminatedUnionSchema ? discriminatedUnionFragment(s, ctx, c) : undefined),
  (s, ctx, c) => (s instanceof TupleSchema ? tupleFragment(s, ctx, c) : undefined),
  (s, ctx, c) => (s instanceof RecordSchema ? recordFragment(s, ctx, c) : undefined),
  (s, ctx, c) => (s instanceof SetSchema ? { type: 'array', items: c(s.item, ctx), uniqueItems: true } : undefined),
  (s, ctx, c) => (s instanceof MapSchema ? mapFragment(s, ctx, c) : undefined),
];

export function tryConvertContainer(schema: AnySchema, ctx: ConvertCtx, convert: Convert): Fragment | undefined {
  for (const matcher of CONTAINER_MATCHERS) {
    const result = matcher(schema, ctx, convert);
    if (result) return result;
  }
  return undefined;
}
