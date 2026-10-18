import { Schema } from '../core/schema';
import type { AnySchema } from '../core/schema';
import { INVALID, describeReceivedType } from '../core/types';
import { withPathSegment } from '../core/context';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';

/** Schema for a native `Map`, validating every key against `keySchema` and every value against
 * `valueSchema`. Rejects any input that isn't a `Map` instance. */
export class MapSchema<K extends AnySchema, V extends AnySchema> extends Schema<Map<K['_output'], V['_output']>> {
  constructor(private keySchema: K, private valueSchema: V) {
    super();
    this._hasAsyncFlag = keySchema._hasAsync || valueSchema._hasAsync;
  }

  _parse(input: unknown, ctx: ParseContext): ParseResult<Map<K['_output'], V['_output']>> {
    if (!(input instanceof Map)) {
      ctx.addIssue({ code: 'invalid_type', params: { expected: 'map', received: describeReceivedType(input) } });
      return INVALID;
    }
    const output = new Map<K['_output'], V['_output']>();
    let anyInvalid = false;
    let i = 0;
    for (const [k, v] of input) {
      const keyResult = withPathSegment(ctx, i, () => this.keySchema._parse(k, ctx));
      const valResult = withPathSegment(ctx, i, () => this.valueSchema._parse(v, ctx));
      if (keyResult instanceof Promise || valResult instanceof Promise) {
        throw new Error('[vali-valid] Async entry in a sync map parse — use parseAsync().');
      }
      if (keyResult.status === 'invalid' || valResult.status === 'invalid') anyInvalid = true;
      else output.set(keyResult.value, valResult.value);
      i++;
    }
    if (anyInvalid) return INVALID;
    return this.runOwnChecks(output, ctx) as ParseResult<Map<K['_output'], V['_output']>>;
  }
}

export function mapSchema<K extends AnySchema, V extends AnySchema>(keySchema: K, valueSchema: V): MapSchema<K, V> {
  return new MapSchema(keySchema, valueSchema);
}
