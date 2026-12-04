import { Schema } from '../core/schema';
import type { AnySchema } from '../core/schema';
import { INVALID, describeReceivedType } from '../core/types';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';

/** Schema for a native `Set`, validating every member against `item`. Rejects any input that
 * isn't a `Set` instance (no coercion from arrays). */
export class SetSchema<T extends AnySchema> extends Schema<Set<T['_output']>> {
  constructor(public item: T) {
    super();
    this._hasAsyncFlag = item._hasAsync;
  }

  _parse(input: unknown, ctx: ParseContext): ParseResult<Set<T['_output']>> {
    if (!(input instanceof Set)) {
      ctx.addIssue({ code: 'invalid_type', params: { expected: 'set', received: describeReceivedType(input) } });
      return INVALID;
    }
    const values = Array.from(input);
    const output = new Set<T['_output']>();
    let anyInvalid = false;
    for (let i = 0; i < values.length; i++) {
      ctx.path.push(i);
      let r: ParseResult<unknown> | Promise<ParseResult<unknown>>;
      try {
        r = this.item._parse(values[i], ctx) as ParseResult<unknown> | Promise<ParseResult<unknown>>;
      } catch (e) {
        // Restores the pre-4944a7c guarantee: a synchronous throw must still pop this segment
        // on its way out, same as the old `withPathSegment`'s `finally` did.
        ctx.path.pop();
        throw e;
      }
      // By the time `_parse()` is reached with a Promise-returning item, the caller is
      // guaranteed to be `.parseAsync()`/`.safeParseAsync()` — see object.ts's `_parse()`
      // comment for the full rationale (same reasoning applies to every container schema).
      //
      // Deliberately NOT popped here when it's a Promise — see array.ts's matching comment
      // (bug fix: nested container async path corruption). Popped once, by `finishItemsAsync()`
      // below, exactly when this item's async work settles.
      if (r instanceof Promise) {
        return this.finishItemsAsync({ values, startIdx: i, pendingFirst: r, output, anyInvalid }, ctx) as unknown as ParseResult<Set<T['_output']>>;
      }
      ctx.path.pop();
      if (r.status === 'invalid') anyInvalid = true; else output.add(r.value as T['_output']);
    }
    if (anyInvalid) return INVALID;
    return this.runOwnChecks(output, ctx) as ParseResult<Set<T['_output']>>;
  }

  /**
   * Async continuation of the item loop, entered the moment an item's `_parse()` returns a
   * Promise. Processes the remaining items SEQUENTIALLY (not `Promise.all`) — see array.ts's
   * `finishItemsAsync()` for why sequential awaiting (re-pushing/popping `ctx.path` around each
   * individual `await`) is required for correct per-item paths.
   */
  private async finishItemsAsync(
    state: { values: unknown[]; startIdx: number; pendingFirst: Promise<ParseResult<unknown>>; output: Set<T['_output']>; anyInvalid: boolean },
    ctx: ParseContext,
  ): Promise<ParseResult<Set<T['_output']>>> {
    const { values, startIdx, pendingFirst, output } = state;
    let anyInvalid = state.anyInvalid;
    for (let i = startIdx; i < values.length; i++) {
      // `startIdx`'s segment is already on `ctx.path` (pushed by the sync loop above and
      // deliberately left there) — pushing it again here would double-push.
      if (i !== startIdx) ctx.path.push(i);
      let r: ParseResult<unknown>;
      try {
        const raw = i === startIdx ? pendingFirst : this.item._parse(values[i], ctx);
        r = raw instanceof Promise ? await raw : raw;
      } finally {
        ctx.path.pop();
      }
      if (r.status === 'invalid') anyInvalid = true; else output.add(r.value as T['_output']);
    }
    if (anyInvalid) return INVALID;
    return this.runOwnChecks(output, ctx) as ParseResult<Set<T['_output']>>;
  }
}

/** Creates a schema validating a `Set` whose every element matches `item`. */
export function setSchema<T extends AnySchema>(item: T): SetSchema<T> {
  return new SetSchema(item);
}
