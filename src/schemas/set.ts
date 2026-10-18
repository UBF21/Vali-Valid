import { Schema } from '../core/schema';
import type { AnySchema } from '../core/schema';
import { INVALID, describeReceivedType } from '../core/types';
import { withPathSegment } from '../core/context';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';

/** Schema for a native `Set`, validating every member against `item`. Rejects any input that
 * isn't a `Set` instance (no coercion from arrays). */
export class SetSchema<T extends AnySchema> extends Schema<Set<T['_output']>> {
  constructor(private item: T) {
    super();
    this._hasAsyncFlag = item._hasAsync;
  }

  _parse(input: unknown, ctx: ParseContext): ParseResult<Set<T['_output']>> {
    if (!(input instanceof Set)) {
      ctx.addIssue({ code: 'invalid_type', params: { expected: 'set', received: describeReceivedType(input) } });
      return INVALID;
    }
    const output = new Set<T['_output']>();
    let anyInvalid = false;
    let i = 0;
    for (const value of input) {
      const r = withPathSegment(ctx, i++, () => this.item._parse(value, ctx));
      if (r instanceof Promise) throw new Error('[vali-valid] Async item in a sync set parse — use parseAsync().');
      if (r.status === 'invalid') anyInvalid = true; else output.add(r.value);
    }
    if (anyInvalid) return INVALID;
    return this.runOwnChecks(output, ctx) as ParseResult<Set<T['_output']>>;
  }
}

export function setSchema<T extends AnySchema>(item: T): SetSchema<T> {
  return new SetSchema(item);
}
