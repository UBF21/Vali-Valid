import type { AnySchema } from '../core/schema';
import { PreprocessSchema } from '../modifiers/preprocess';
import { CodecSchema } from '../schemas/codec';
import { LazySchema } from '../schemas/lazy';
import { applyNullable } from './checks';
import type { ConvertCtx, Fragment } from './checks';

type Convert = (schema: AnySchema, ctx: ConvertCtx) => Fragment;

function defaultFragment(schema: { inner: AnySchema; defaultValue: unknown | (() => unknown) }, ctx: ConvertCtx, convert: Convert): Fragment {
  const fragment = convert(schema.inner, ctx);
  let resolved: unknown;
  if (typeof schema.defaultValue === 'function') {
    try {
      resolved = (schema.defaultValue as () => unknown)();
    } catch {
      resolved = undefined;
    }
  } else {
    resolved = schema.defaultValue;
  }
  return resolved === undefined ? fragment : { ...fragment, default: resolved };
}

function codecFragment(schema: CodecSchema<any, any>, ctx: ConvertCtx, convert: Convert): Fragment {
  const fragment = convert(schema.inputSchema, ctx);
  const existing = fragment['x-vali-valid'] as Record<string, unknown> | undefined;
  fragment['x-vali-valid'] = { ...existing, kind: 'codec', note: 'represents the wire (pre-decode) shape' };
  return fragment;
}

function lazyFragment(schema: LazySchema<any>, ctx: ConvertCtx, convert: Convert): Fragment {
  if (ctx.seen.has(schema)) {
    throw new Error(
      '[vali-valid] Recursive schema detected in toJSONSchema()/toOpenAPI() — $ref/$defs are not ' +
        'supported; convert the non-recursive part manually.',
    );
  }
  ctx.seen.add(schema);
  try {
    return convert(schema.resolve(), ctx);
  } finally {
    ctx.seen.delete(schema);
  }
}

// Modifiers whose wrapper class is produced by a factory (see `core/schema.ts`'s module-scope
// `*SchemaClass` consts) — not exported as real values, so `constructor.name` is the only way to
// recognize them (same convention as `vali-valid/queryparams`'s cross-bundle `instanceof` fix).
const NAME_HANDLERS: Record<string, (schema: any, ctx: ConvertCtx, convert: Convert) => Fragment> = {
  OptionalSchema: (s, ctx, c) => c(s.inner, ctx),
  NullableSchema: (s, ctx, c) => applyNullable(c(s.inner, ctx), ctx.dialect),
  NullishSchema: (s, ctx, c) => applyNullable(c(s.inner, ctx), ctx.dialect),
  DefaultSchema: (s, ctx, c) => defaultFragment(s, ctx, c),
  CatchSchema: (s, ctx, c) => c(s.inner, ctx),
  TransformSchema: (s, ctx, c) => c(s.inner, ctx),
  PipeSchema: (s, ctx, c) => c(s.source, ctx),
  WhenSchema: (s, ctx, c) => c(s.base, ctx),
};

export function tryConvertModifier(schema: AnySchema, ctx: ConvertCtx, convert: Convert): Fragment | undefined {
  const handler = NAME_HANDLERS[schema.constructor.name];
  if (handler) return handler(schema, ctx, convert);
  if (schema instanceof PreprocessSchema) return convert(schema.inner, ctx);
  if (schema instanceof CodecSchema) return codecFragment(schema, ctx, convert);
  if (schema instanceof LazySchema) return lazyFragment(schema, ctx, convert);
  return undefined;
}
