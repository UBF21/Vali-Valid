import { Schema } from '../core/schema';
import type { AnySchema } from '../core/schema';
import { INVALID, describeReceivedType } from '../core/types';
import { withPathSegment } from '../core/context';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';

type InferTuple<Items extends readonly AnySchema[]> = { [K in keyof Items]: Items[K] extends AnySchema ? Items[K]['_output'] : never };

/** Schema for a fixed-length array where each position has its own schema (`items`). Input must
 * have exactly `items.length` elements, unless a `rest` schema is given — in which case any
 * extra trailing elements are validated against `rest` instead of causing a length mismatch. */
export class TupleSchema<Items extends readonly AnySchema[]> extends Schema<InferTuple<Items>> {
  constructor(private items: Items, private rest?: AnySchema) {
    super();
    this._hasAsyncFlag = items.some((i) => i._hasAsync) || (rest?._hasAsync ?? false);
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
    for (let i = 0; i < this.items.length; i++) {
      const r = withPathSegment(ctx, i, () => this.items[i]._parse(input[i], ctx));
      if (r instanceof Promise) throw new Error('[vali-valid] Async item in a sync tuple parse — use parseAsync().');
      if (r.status === 'invalid') anyInvalid = true; else output.push(r.value);
    }
    if (this.rest) {
      for (let i = this.items.length; i < input.length; i++) {
        const r = withPathSegment(ctx, i, () => this.rest!._parse(input[i], ctx));
        if (r instanceof Promise) throw new Error('[vali-valid] Async item in a sync tuple parse — use parseAsync().');
        if (r.status === 'invalid') anyInvalid = true; else output.push(r.value);
      }
    }
    if (anyInvalid) return INVALID;
    return this.runOwnChecks(output as InferTuple<Items>, ctx) as ParseResult<InferTuple<Items>>;
  }
}

export function tuple<Items extends readonly AnySchema[]>(items: Items, rest?: AnySchema): TupleSchema<Items> {
  return new TupleSchema(items, rest);
}
