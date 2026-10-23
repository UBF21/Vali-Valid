import type { Schema as SchemaBase, AnySchema } from '../core/schema';
import { valid, INVALID, hasBlockingIssues } from '../core/types';
import { createRootContext } from '../core/context';
import type { ParseContext } from '../core/context';
import type { ParseResult, Issue } from '../core/types';

type InferUnion<Members extends readonly AnySchema[]> = Members[number]['_output'];

type MemberOutcome = { matched: true; value: unknown } | { matched: false; issues: Issue[] };

/** Computes a member's outcome against its own already-settled `subCtx`/`result`. */
function toOutcome(result: ParseResult<unknown>, subCtx: ParseContext): MemberOutcome {
  if (result.status === 'valid' && !hasBlockingIssues(subCtx.issues)) {
    return { matched: true, value: result.value };
  }
  return { matched: false, issues: subCtx.issues };
}

/** Tries a single union member against `input`, reporting match/issues without touching `ctx`.
 * Returns a `Promise` when the member's own `_parse()` is async — by the time `_parse()` is
 * reached with a Promise-returning member, the caller is guaranteed to be `.parseAsync()`/
 * `.safeParseAsync()` (see `Schema.parse()`/`.safeParse()`'s `_hasAsync` guard), so it's safe to
 * propagate instead of throwing. */
function tryMember(member: AnySchema, input: unknown, ctx: ParseContext): MemberOutcome | Promise<MemberOutcome> {
  const subCtx = createRootContext(input, { criteriaMode: ctx.criteriaMode, locale: ctx.locale, ruleSets: ctx.ruleSets });
  // `createRootContext` always sets depth 0 (correct for a genuine root parse), but this is a
  // nested sub-parse — propagate the parent's recursion depth so `lazy()`-recursive shapes that
  // route through a union member still accumulate depth across levels. Without this, MAX_PARSE_DEPTH
  // never fires for this recursion shape — see post-ship audit fix 3a.
  subCtx.depth = ctx.depth;
  const result = member._parse(input, subCtx);
  if (result instanceof Promise) return result.then((r) => toOutcome(r, subCtx));
  return toOutcome(result, subCtx);
}

/** Shared state for one `runUnion()` call, bundled so the sync loop and the async continuation
 * below both take a single param regardless of how many pieces of state the walk needs. */
interface UnionWalk {
  members: readonly AnySchema[];
  input: unknown;
  ctx: ParseContext;
  unionErrors: Issue[][];
}

function finishNoMatch(walk: UnionWalk): ParseResult<unknown> {
  walk.ctx.addIssue({ code: 'union', unionErrors: walk.unionErrors });
  return INVALID;
}

/** Applies one member's settled outcome: either the final match, or records its issues and
 * reports there's more work left (`done: false`) — shared by the sync loop and the async
 * continuation below so neither duplicates this branching. */
function applyOutcome(walk: UnionWalk, outcome: MemberOutcome): { done: true; result: ParseResult<unknown> } | { done: false } {
  if (outcome.matched) return { done: true, result: valid(outcome.value) };
  walk.unionErrors.push(outcome.issues);
  return { done: false };
}

/** Sequential continuation used ONLY once a member has actually gone async — a plain `for` loop
 * (not recursion), so it doesn't add per-member native stack frames the way a recursive trampoline
 * would; `await` works uniformly whether `tryMember()`'s next result is sync or a Promise, so this
 * single loop also carries any later members all the way to completion, async or not. Never started
 * eagerly — only reached via `runUnion()`'s sync loop handing off at the first async member — so the
 * fully-sync case below never executes this at all and keeps its original stack-depth profile exactly
 * (load-bearing for `lazy()`-recursive union shapes, which are sensitive to extra call-stack depth
 * per level — see post-ship audit fix 3a). */
async function continueUnionAsync(walk: UnionWalk, startIdx: number): Promise<ParseResult<unknown>> {
  for (let idx = startIdx; idx < walk.members.length; idx++) {
    const outcome = await tryMember(walk.members[idx], walk.input, walk.ctx);
    const applied = applyOutcome(walk, outcome);
    if (applied.done) return applied.result;
  }
  return finishNoMatch(walk);
}

/** First-match-wins over `members`; reports a single `union` issue with `unionErrors` if none match.
 * Sequential: member N+1 is never tried until member N's outcome (matched or not) is known, even
 * when member N is async — required for correct first-match-wins semantics and to avoid needlessly
 * starting a later member before an earlier one resolves. The loop below is a PLAIN synchronous
 * `for` loop — it only ever hands off to `continueUnionAsync()` the moment a member is actually
 * async, so the all-sync case (the overwhelmingly common one) returns a plain `ParseResult`, not a
 * `Promise`, with zero added recursion/stack overhead versus before this fix. */
function runUnion(
  members: readonly AnySchema[],
  input: unknown,
  ctx: ParseContext,
): ParseResult<unknown> | Promise<ParseResult<unknown>> {
  const walk: UnionWalk = { members, input, ctx, unionErrors: [] };
  for (let idx = 0; idx < members.length; idx++) {
    const outcome = tryMember(members[idx], input, ctx);
    if (outcome instanceof Promise) return outcome.then((o) => continueFromAsyncOutcome(walk, idx, o));
    const applied = applyOutcome(walk, outcome);
    if (applied.done) return applied.result;
  }
  return finishNoMatch(walk);
}

function continueFromAsyncOutcome(walk: UnionWalk, idx: number, outcome: MemberOutcome): ParseResult<unknown> | Promise<ParseResult<unknown>> {
  const applied = applyOutcome(walk, outcome);
  if (applied.done) return applied.result;
  return continueUnionAsync(walk, idx + 1);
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
      if (result instanceof Promise) {
        return result.then((r) => this.finishResult(r, ctx)) as unknown as ParseResult<InferUnion<Members>>;
      }
      return this.finishResult(result, ctx) as ParseResult<InferUnion<Members>>;
    }

    // Public (not private) — rollup-plugin-dts inlines this class as an anonymous class expression
    // when bundling multiple entries, and TS4094 forbids private/protected members on class
    // expressions; see `core/schema.ts`'s `_checks`/`_metaInfo` for the same root cause.
    finishResult(result: ParseResult<unknown>, ctx: ParseContext): ParseResult<unknown> | Promise<ParseResult<unknown>> {
      if (result.status === 'invalid') return INVALID;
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
