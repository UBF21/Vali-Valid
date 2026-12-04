import { Schema } from '../core/schema';
import type { AnySchema } from '../core/schema';
import { INVALID, describeReceivedType } from '../core/types';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';

/** Schema for a native `Map`, validating every key against `keySchema` and every value against
 * `valueSchema`. Rejects any input that isn't a `Map` instance. */
export class MapSchema<K extends AnySchema, V extends AnySchema> extends Schema<Map<K['_output'], V['_output']>> {
  constructor(public keySchema: K, public valueSchema: V) {
    super();
    this._hasAsyncFlag = keySchema._hasAsync || valueSchema._hasAsync;
  }

  _parse(input: unknown, ctx: ParseContext): ParseResult<Map<K['_output'], V['_output']>> {
    if (!(input instanceof Map)) {
      ctx.addIssue({ code: 'invalid_type', params: { expected: 'map', received: describeReceivedType(input) } });
      return INVALID;
    }
    const entries = Array.from(input.entries());
    const output = new Map<K['_output'], V['_output']>();
    let anyInvalid = false;
    for (let i = 0; i < entries.length; i++) {
      const [k, v] = entries[i];
      // Both the key and value check for one entry share the SAME path segment `i` — pushed
      // once here (not twice, one per check, as the old `withPathSegment`-per-check version did)
      // so there is exactly one segment to own and pop once this entry's async work settles.
      ctx.path.push(i);
      let keyResult: ParseResult<unknown> | Promise<ParseResult<unknown>>;
      let valResult: ParseResult<unknown> | Promise<ParseResult<unknown>>;
      try {
        keyResult = this.keySchema._parse(k, ctx) as ParseResult<unknown> | Promise<ParseResult<unknown>>;
        valResult = this.valueSchema._parse(v, ctx) as ParseResult<unknown> | Promise<ParseResult<unknown>>;
      } catch (e) {
        // Restores the pre-4944a7c guarantee: a synchronous throw (from either the key or the
        // value check) must still pop this segment on its way out, same as the old
        // `withPathSegment`'s `finally` did.
        ctx.path.pop();
        throw e;
      }
      // By the time `_parse()` is reached with a Promise-returning entry, the caller is
      // guaranteed to be `.parseAsync()`/`.safeParseAsync()` — see object.ts's `_parse()`
      // comment for the full rationale (same reasoning applies to every container schema).
      //
      // Deliberately NOT popped here when either is a Promise — see array.ts's matching comment
      // (bug fix: nested container async path corruption). Popped once, by `finishEntriesAsync()`
      // below, exactly when this entry's async work settles.
      if (keyResult instanceof Promise || valResult instanceof Promise) {
        return this.finishEntriesAsync({ entries, startIdx: i, pendingKeyFirst: keyResult, pendingValFirst: valResult, output, anyInvalid }, ctx) as unknown as ParseResult<Map<K['_output'], V['_output']>>;
      }
      ctx.path.pop();
      if (keyResult.status === 'invalid' || valResult.status === 'invalid') anyInvalid = true;
      else output.set(keyResult.value as K['_output'], valResult.value as V['_output']);
    }
    if (anyInvalid) return INVALID;
    return this.runOwnChecks(output, ctx) as ParseResult<Map<K['_output'], V['_output']>>;
  }

  /**
   * Async continuation of the entry loop, entered the moment a key's or value's `_parse()`
   * returns a Promise. Processes the remaining entries SEQUENTIALLY (not `Promise.all`) — see
   * array.ts's `finishItemsAsync()` for why sequential awaiting (re-pushing/popping `ctx.path`
   * around each individual `await`) is required for correct per-entry paths. Key and value for
   * the same entry share one path segment (matching the original sync loop's path semantics).
   */
  private async finishEntriesAsync(
    state: {
      entries: [unknown, unknown][];
      startIdx: number;
      pendingKeyFirst: ParseResult<unknown> | Promise<ParseResult<unknown>>;
      pendingValFirst: ParseResult<unknown> | Promise<ParseResult<unknown>>;
      output: Map<K['_output'], V['_output']>;
      anyInvalid: boolean;
    },
    ctx: ParseContext,
  ): Promise<ParseResult<Map<K['_output'], V['_output']>>> {
    const { entries, startIdx, pendingKeyFirst, pendingValFirst, output } = state;
    let anyInvalid = state.anyInvalid;
    for (let i = startIdx; i < entries.length; i++) {
      const [k, v] = entries[i];
      // `startIdx`'s segment is already on `ctx.path` (pushed by the sync loop above and
      // deliberately left there) — pushing it again here would double-push.
      if (i !== startIdx) ctx.path.push(i);
      let keyResult: ParseResult<unknown>;
      let valResult: ParseResult<unknown>;
      try {
        const rawKey = i === startIdx ? pendingKeyFirst : this.keySchema._parse(k, ctx);
        keyResult = rawKey instanceof Promise ? await rawKey : rawKey;
        const rawVal = i === startIdx ? pendingValFirst : this.valueSchema._parse(v, ctx);
        valResult = rawVal instanceof Promise ? await rawVal : rawVal;
      } finally {
        ctx.path.pop();
      }
      if (keyResult.status === 'invalid' || valResult.status === 'invalid') anyInvalid = true;
      else output.set(keyResult.value as K['_output'], valResult.value as V['_output']);
    }
    if (anyInvalid) return INVALID;
    return this.runOwnChecks(output, ctx) as ParseResult<Map<K['_output'], V['_output']>>;
  }
}

/** Creates a schema validating a `Map` whose every key/value pair matches `keySchema`/`valueSchema`. */
export function mapSchema<K extends AnySchema, V extends AnySchema>(keySchema: K, valueSchema: V): MapSchema<K, V> {
  return new MapSchema(keySchema, valueSchema);
}
