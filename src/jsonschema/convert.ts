import type { AnySchema } from '../core/schema';
import { applyChecks, applyMeta, notRepresentable, ARRAY_CHECK_MAP } from './checks';
import type { ConvertCtx, Fragment } from './checks';
import { tryConvertModifier } from './modifiers';
import { tryConvertLeaf } from './leaves';
import { tryConvertContainer } from './containers';

function arrayFragment(schema: AnySchema, ctx: ConvertCtx): Fragment {
  const { item } = schema as unknown as { item: AnySchema };
  const fragment: Fragment = { type: 'array', items: convertCore(item, ctx) };
  applyChecks(schema, ARRAY_CHECK_MAP, fragment);
  applyMeta(schema, fragment);
  return fragment;
}

function unionFragment(schema: AnySchema, ctx: ConvertCtx): Fragment {
  const { members } = schema as unknown as { members: AnySchema[] };
  const fragment: Fragment = { anyOf: members.map((m) => convertCore(m, ctx)) };
  applyMeta(schema, fragment);
  return fragment;
}

function intersectionFragment(schema: AnySchema, ctx: ConvertCtx): Fragment {
  const { a, b } = schema as unknown as { a: AnySchema; b: AnySchema };
  return { allOf: [convertCore(a, ctx), convertCore(b, ctx)] };
}

// `ArraySchema`/`UnionSchema`/`IntersectionSchema` are factory-produced (not a real exported
// class — see `modifiers.ts`'s comment), so these three are dispatched by name here instead of
// living in `containers.ts` alongside the `instanceof`-checked container kinds.
const CTOR_NAME_HANDLERS: Record<string, (schema: AnySchema, ctx: ConvertCtx) => Fragment> = {
  ArraySchema: arrayFragment,
  UnionSchema: unionFragment,
  IntersectionSchema: intersectionFragment,
};

/**
 * Recursive core — not exported directly; `./index.ts`'s `toJSONSchema()`/`toOpenAPI()` wrap this
 * with the dialect choice and (for `toJSONSchema()`) the top-level `$schema` key. Scope cuts (all
 * deliberate, each flagged via `x-vali-valid.representable: false` on the affected fragment
 * rather than a silently-wrong mapping): `bigint`/`date` get a plausible string encoding
 * (numeric-string / ISO date-time) with no runtime enforcement that the value really is a
 * `bigint`/`Date`; `symbol`/`function`/`promise`/`instanceOf`/`file`/`image`/`map` have no JSON
 * representation at all and fall back to an unconstrained fragment. `lazy()` has no `$ref`/
 * `$defs` support — a genuinely self-referential schema throws instead of stack-overflowing or
 * silently truncating (see `modifiers.ts`'s `lazyFragment()`).
 */
export function convertCore(schema: AnySchema, ctx: ConvertCtx): Fragment {
  const modifierResult = tryConvertModifier(schema, ctx, convertCore);
  if (modifierResult) return modifierResult;

  const byName = CTOR_NAME_HANDLERS[schema.constructor.name];
  if (byName) return byName(schema, ctx);

  const leafResult = tryConvertLeaf(schema);
  if (leafResult) return leafResult;

  const containerResult = tryConvertContainer(schema, ctx, convertCore);
  if (containerResult) return containerResult;

  // Anything left (symbol/void/function/promise/instanceOf, file/image, and any future schema
  // kind this converter doesn't know about yet) has no JSON representation — flagged, not guessed.
  return notRepresentable(schema.constructor.name);
}
