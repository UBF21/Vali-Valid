import type { Schema as SchemaBase, AnySchema } from '../core/schema';
import { valid, INVALID } from '../core/types';
import { createRootContext } from '../core/context';
import type { ParseContext } from '../core/context';
import type { ParseResult, Issue } from '../core/types';

type InferUnion<Members extends readonly AnySchema[]> = Members[number]['_output'];

type MemberOutcome = { matched: true; value: unknown } | { matched: false; issues: Issue[] };

/** Tries a single union member against `input`, reporting match/issues without touching `ctx`. */
function tryMember(member: AnySchema, input: unknown, ctx: ParseContext): MemberOutcome {
  const subCtx = createRootContext(input, { criteriaMode: ctx.criteriaMode, locale: ctx.locale });
  // `createRootContext` always sets depth 0 (correct for a genuine root parse), but this is a
  // nested sub-parse — propagate the parent's recursion depth so `lazy()`-recursive shapes that
  // route through a union member still accumulate depth across levels. Without this, MAX_PARSE_DEPTH
  // never fires for this recursion shape — see post-ship audit fix 3a.
  subCtx.depth = ctx.depth;
  const result = member._parse(input, subCtx);
  if (result instanceof Promise) throw new Error('[vali-valid] Async union member in sync parse — use parseAsync().');
  if (result.status === 'valid' && subCtx.issues.length === 0) {
    return { matched: true, value: result.value };
  }
  return { matched: false, issues: subCtx.issues };
}

/** First-match-wins over `members`; reports a single `union` issue with `unionErrors` if none match. */
function runUnion(members: readonly AnySchema[], input: unknown, ctx: ParseContext): ParseResult<unknown> {
  const unionErrors: Issue[][] = [];
  for (const member of members) {
    const outcome = tryMember(member, input, ctx);
    if (outcome.matched) return valid(outcome.value);
    unionErrors.push(outcome.issues);
  }
  ctx.addIssue({ code: 'union', unionErrors });
  return INVALID;
}

/** Factory producing the `UnionSchema` class (see `schema.ts`'s module-scope `UnionSchemaClass`
 * for why it's parameterized). The resulting class tries each of `members` in order and succeeds
 * on the first match; if none match, reports a single `union` issue whose `unionErrors` holds the
 * per-member issue list (for diagnostics — no member's issues are reported individually). */
export function createUnionSchema(SchemaClass: typeof SchemaBase) {
  return class UnionSchema<Members extends readonly AnySchema[]> extends (SchemaClass as any) {
    constructor(public members: Members) {
      super();
      (this as any)._hasAsyncFlag = members.some((m) => m._hasAsync);
    }

    _parse(input: unknown, ctx: ParseContext): ParseResult<InferUnion<Members>> {
      const result = runUnion(this.members, input, ctx);
      if (result.status === 'invalid') return INVALID as ParseResult<InferUnion<Members>>;
      // Runs this union's OWN `.refine()`/`.superRefine()` against the matched member's value —
      // see post-ship audit fix 1 (UnionSchema previously never ran its own checks at all).
      return (this as any).runOwnChecks(result.value, ctx);
    }
  };
}

/**
 * External type of what `union(members)`/`.or()` instances look like — decoupled from the
 * factory class's own generics (same convention as `ArraySchema<T>` in `./array`).
 */
export type UnionSchema<Members extends readonly AnySchema[]> = SchemaBase<InferUnion<Members>, InferUnion<Members>>;

/**
 * Standalone factory — re-exported from `core/schema.ts`, which holds the real value-level
 * `UnionSchemaClass = createUnionSchema(Schema)` built at module scope (the same instance
 * `.or()` uses). `union(members)` constructs ONE `UnionSchemaClass` with ALL members
 * directly there — never via repeated `.or()` folding, which would nest `unionErrors`
 * instead of keeping it flat for 3+ members.
 */
export { union } from '../core/schema';
