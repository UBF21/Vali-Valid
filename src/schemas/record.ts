import { Schema } from '../core/schema';
import type { AnySchema } from '../core/schema';
import { INVALID, describeReceivedType } from '../core/types';
import { withPathSegment } from '../core/context';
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
  constructor(private keySchema: K, private valueSchema: V) {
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
    for (const key of Object.keys(record)) {
      if (UNSAFE_KEYS.has(key)) continue;
      const keyResult = this.keySchema._parse(key, ctx);
      const valResult = withPathSegment(ctx, key, () => this.valueSchema._parse(record[key], ctx));
      if (keyResult instanceof Promise || valResult instanceof Promise) {
        throw new Error('[vali-valid] Async field in a sync record parse — use parseAsync().');
      }
      if (keyResult.status === 'invalid' || valResult.status === 'invalid') anyInvalid = true;
      else output[key] = valResult.value;
    }
    if (anyInvalid) return INVALID;
    return this.runOwnChecks(output as Record<string, V['_output']>, ctx) as ParseResult<Record<string, V['_output']>>;
  }
}

export function record<K extends Schema<string, any>, V extends AnySchema>(keySchema: K, valueSchema: V): RecordSchema<K, V> {
  return new RecordSchema(keySchema, valueSchema);
}
