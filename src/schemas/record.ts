import { Schema } from '../core/schema';
import type { AnySchema } from '../core/schema';
import { INVALID, describeReceivedType } from '../core/types';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';

// Keys that would otherwise let attacker-controlled input set the returned object's own
// prototype via bracket assignment (`output[key] = ...`) — dropped silently, same as an
// "unknown-ish" key would be under 'strip' semantics (see ObjectSchema).
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/** Schema for a plain object with dynamic keys: every key is validated against `keySchema` and
 * every value against `valueSchema`. Unlike `ObjectSchema`, there is no fixed shape — any number
 * of keys is allowed. `__proto__`/`constructor`/`prototype` keys are always dropped for safety. */
export class RecordSchema<K extends Schema<string, any>, V extends AnySchema> extends Schema<Record<string, V['_output']>> {
  constructor(public keySchema: K, public valueSchema: V) {
    super();
    this._hasAsyncFlag = keySchema._hasAsync || valueSchema._hasAsync;
  }

  _parse(input: unknown, ctx: ParseContext): ParseResult<Record<string, V['_output']>> {
    if (typeof input !== 'object' || input === null || Array.isArray(input)) {
      ctx.addIssue({ code: 'invalid_type', params: { expected: 'object', received: describeReceivedType(input) } });
      return INVALID;
    }
    const record = input as Record<string, unknown>;
    const output: Record<string, unknown> = {};
    let anyInvalid = false;
    const keys = Object.keys(record).filter((k) => !UNSAFE_KEYS.has(k));
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];
      const keyResult = this.keySchema._parse(key, ctx) as ParseResult<unknown> | Promise<ParseResult<unknown>>;
      ctx.path.push(key);
      let valResult: ParseResult<unknown> | Promise<ParseResult<unknown>>;
      try {
        valResult = this.valueSchema._parse(record[key], ctx) as ParseResult<unknown> | Promise<ParseResult<unknown>>;
      } catch (e) {
        // Restores the pre-4944a7c guarantee: a synchronous throw must still pop this segment
        // on its way out, same as the old `withPathSegment`'s `finally` did.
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
        return this.finishEntriesAsync({ record, keys, startIdx: i, pendingKeyFirst: keyResult, pendingValFirst: valResult, output, anyInvalid }, ctx) as unknown as ParseResult<Record<string, V['_output']>>;
      }
      ctx.path.pop();
      if (keyResult.status === 'invalid' || valResult.status === 'invalid') anyInvalid = true;
      else output[key] = valResult.value;
    }
    if (anyInvalid) return INVALID;
    return this.runOwnChecks(output as Record<string, V['_output']>, ctx) as ParseResult<Record<string, V['_output']>>;
  }

  /**
   * Async continuation of the entry loop, entered the moment a key's or value's `_parse()`
   * returns a Promise. Processes the remaining entries SEQUENTIALLY (not `Promise.all`) — see
   * array.ts's `finishItemsAsync()` for why sequential awaiting (re-pushing/popping `ctx.path`
   * around each individual `await`) is required for correct per-entry paths. Note: like the
   * original sync loop, `keyResult` is evaluated WITHOUT a path segment pushed (pre-existing
   * behavior, unchanged) — only the value gets `ctx.path` set to the entry's key.
   */
  private async finishEntriesAsync(
    state: {
      record: Record<string, unknown>;
      keys: string[];
      startIdx: number;
      pendingKeyFirst: ParseResult<unknown> | Promise<ParseResult<unknown>>;
      pendingValFirst: ParseResult<unknown> | Promise<ParseResult<unknown>>;
      output: Record<string, unknown>;
      anyInvalid: boolean;
    },
    ctx: ParseContext,
  ): Promise<ParseResult<Record<string, V['_output']>>> {
    const { record, keys, startIdx, pendingKeyFirst, pendingValFirst, output } = state;
    let anyInvalid = state.anyInvalid;
    for (let i = startIdx; i < keys.length; i++) {
      const key = keys[i];
      // `startIdx`'s segment is already on `ctx.path` (pushed by the sync loop above and
      // deliberately left there) — `pushed` tracks whether a pop is owed so a key rejection
      // (which can fire before this entry's own push, for i !== startIdx) can never pop a
      // segment it never pushed, nor leak the one the sync loop already left behind.
      let pushed = i === startIdx;
      try {
        const rawKey = i === startIdx ? pendingKeyFirst : this.keySchema._parse(key, ctx);
        const keyResult = rawKey instanceof Promise ? await rawKey : rawKey;
        if (i !== startIdx) {
          ctx.path.push(key);
          pushed = true;
        }
        const rawVal = i === startIdx ? pendingValFirst : this.valueSchema._parse(record[key], ctx);
        const valResult = rawVal instanceof Promise ? await rawVal : rawVal;
        if (keyResult.status === 'invalid' || valResult.status === 'invalid') anyInvalid = true;
        else output[key] = valResult.value;
      } finally {
        if (pushed) ctx.path.pop();
      }
    }
    if (anyInvalid) return INVALID;
    return this.runOwnChecks(output as Record<string, V['_output']>, ctx) as ParseResult<Record<string, V['_output']>>;
  }
}

/** Creates a schema validating a plain object whose every key/value pair matches `keySchema`/`valueSchema`. */
export function record<K extends Schema<string, any>, V extends AnySchema>(keySchema: K, valueSchema: V): RecordSchema<K, V> {
  return new RecordSchema(keySchema, valueSchema);
}
