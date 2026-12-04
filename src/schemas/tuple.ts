import { Schema } from '../core/schema';
import type { AnySchema } from '../core/schema';
import { INVALID, describeReceivedType } from '../core/types';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';

type InferTuple<Items extends readonly AnySchema[]> = { [K in keyof Items]: Items[K] extends AnySchema ? Items[K]['_output'] : never };

/** Schema for a fixed-length array where each position has its own schema (`items`). Input must
 * have exactly `items.length` elements, unless a `rest` schema is given — in which case any
 * extra trailing elements are validated against `rest` instead of causing a length mismatch. */
export class TupleSchema<Items extends readonly AnySchema[]> extends Schema<InferTuple<Items>> {
  constructor(public items: Items, public rest?: AnySchema) {
    super();
    this._hasAsyncFlag = items.some((i) => i._hasAsync) || (rest?._hasAsync ?? false);
  }

  private schemaForIndex(i: number): AnySchema {
    return i < this.items.length ? this.items[i] : this.rest!;
  }

  _parse(input: unknown, ctx: ParseContext): ParseResult<InferTuple<Items>> {
    if (!Array.isArray(input)) {
      ctx.addIssue({ code: 'invalid_type', params: { expected: 'tuple', received: describeReceivedType(input) } });
      return INVALID;
    }
    if (input.length < this.items.length || (!this.rest && input.length > this.items.length)) {
      ctx.addIssue({ code: 'invalid_tuple_length', message: `Expected exactly ${this.items.length} items`, params: { expected: this.items.length } });
      return INVALID;
    }
    const output: unknown[] = [];
    let anyInvalid = false;
    const total = this.rest ? input.length : this.items.length;
    for (let i = 0; i < total; i++) {
      ctx.path.push(i);
      let r: ParseResult<unknown> | Promise<ParseResult<unknown>>;
      try {
        r = this.schemaForIndex(i)._parse(input[i], ctx) as ParseResult<unknown> | Promise<ParseResult<unknown>>;
      } catch (e) {
        // Restores the pre-4944a7c guarantee: a synchronous throw must still pop this segment
        // on its way out, same as the old `withPathSegment`'s `finally` did.
        ctx.path.pop();
        throw e;
      }
      // By the time `_parse()` is reached with a Promise-returning position, the caller is
      // guaranteed to be `.parseAsync()`/`.safeParseAsync()` — see object.ts's `_parse()` comment
      // for the full rationale (same reasoning applies to every container schema).
      //
      // Deliberately NOT popped here when it's a Promise — see array.ts's matching comment
      // (bug fix: nested container async path corruption). Popped once, by `finishItemsAsync()`
      // below, exactly when this position's async work settles.
      if (r instanceof Promise) {
        return this.finishItemsAsync({ input, total, startIdx: i, pendingFirst: r, output, anyInvalid }, ctx) as unknown as ParseResult<InferTuple<Items>>;
      }
      ctx.path.pop();
      if (r.status === 'invalid') anyInvalid = true; else output.push(r.value);
    }
    if (anyInvalid) return INVALID;
    return this.runOwnChecks(output as InferTuple<Items>, ctx) as ParseResult<InferTuple<Items>>;
  }

  /**
   * Async continuation of the position loop, entered the moment a position's `_parse()` returns a
   * Promise. Processes the remaining positions (fixed items, then rest items) SEQUENTIALLY (not
   * `Promise.all`) — see array.ts's `finishItemsAsync()` for why sequential awaiting (re-pushing/
   * popping `ctx.path` around each individual `await`) is required for correct per-position paths.
   */
  private async finishItemsAsync(
    state: { input: unknown[]; total: number; startIdx: number; pendingFirst: Promise<ParseResult<unknown>>; output: unknown[]; anyInvalid: boolean },
    ctx: ParseContext,
  ): Promise<ParseResult<InferTuple<Items>>> {
    const { input, total, startIdx, pendingFirst, output } = state;
    let anyInvalid = state.anyInvalid;
    for (let i = startIdx; i < total; i++) {
      // `startIdx`'s segment is already on `ctx.path` (pushed by the sync loop above and
      // deliberately left there) — pushing it again here would double-push.
      if (i !== startIdx) ctx.path.push(i);
      let r: ParseResult<unknown>;
      try {
        const raw = i === startIdx ? pendingFirst : this.schemaForIndex(i)._parse(input[i], ctx);
        r = raw instanceof Promise ? await raw : raw;
      } finally {
        ctx.path.pop();
      }
      if (r.status === 'invalid') anyInvalid = true; else output.push(r.value);
    }
    if (anyInvalid) return INVALID;
    return this.runOwnChecks(output as InferTuple<Items>, ctx) as ParseResult<InferTuple<Items>>;
  }
}

/**
 * Creates a schema validating a fixed-length, positionally-typed array — each element of `items`
 * validates the value at that same index. Pass `rest` to additionally allow (and validate) any
 * number of trailing elements beyond `items.length`.
 *
 * @example
 * ```ts
 * const point = vv.tuple([vv.number(), vv.number()]); // [number, number]
 * const scores = vv.tuple([vv.string()], vv.number()); // [string, ...number[]]
 * ```
 */
export function tuple<Items extends readonly AnySchema[]>(items: Items, rest?: AnySchema): TupleSchema<Items> {
  return new TupleSchema(items, rest);
}
