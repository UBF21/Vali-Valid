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
  ctx.addIssue({ code: 'union', message: 'No coincide ninguna variante', unionErrors });
  return INVALID;
}

export function createUnionSchema(SchemaClass: typeof SchemaBase) {
  return class UnionSchema<Members extends readonly AnySchema[]> extends (SchemaClass as any) {
    constructor(private members: Members) {
      super();
      (this as any)._hasAsyncFlag = members.some((m) => m._hasAsync);
    }

    _parse(input: unknown, ctx: ParseContext): ParseResult<InferUnion<Members>> {
      return runUnion(this.members, input, ctx) as ParseResult<InferUnion<Members>>;
    }
  };
}

/**
 * External type of what `union(members)`/`.or()` instances look like — decoupled from the
 * factory class's own generics (same convention as `ArraySchema<T>` in `./array`).
 */
export type UnionSchema<Members extends readonly AnySchema[]> = SchemaBase<InferUnion<Members>, InferUnion<Members>>;

/**
 * Standalone factory — `union(members)` is built by chaining `.or()` across the members,
 * the same delegation trick `array(item)` uses (`item.array()`): the single construction
 * site for the union class lives in `core/schema.ts` (`UnionSchemaClass`, created once at
 * module scope), never here — this avoids a second circular-construction path.
 */
export function union<Members extends readonly AnySchema[]>(members: Members): UnionSchema<Members> {
  const [first, ...rest] = members;
  return rest.reduce((acc: AnySchema, m: AnySchema) => acc.or(m), first) as unknown as UnionSchema<Members>;
}
