import { Schema } from '../core/schema';
import type { AnySchema } from '../core/schema';
import { valid, INVALID } from '../core/types';
import { withPathSegment } from '../core/context';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';

export class MapSchema<K extends AnySchema, V extends AnySchema> extends Schema<Map<K['_output'], V['_output']>> {
  constructor(private keySchema: K, private valueSchema: V) { super(); }

  _parse(input: unknown, ctx: ParseContext): ParseResult<Map<K['_output'], V['_output']>> {
    if (!(input instanceof Map)) {
      ctx.addIssue({ code: 'invalid_type', message: 'Expected a Map' });
      return INVALID;
    }
    const output = new Map<K['_output'], V['_output']>();
    let anyInvalid = false;
    let i = 0;
    for (const [k, v] of input) {
      const keyResult = withPathSegment(ctx, i, () => this.keySchema._parse(k, ctx));
      const valResult = withPathSegment(ctx, i, () => this.valueSchema._parse(v, ctx));
      if ((keyResult as any).status === 'invalid' || (valResult as any).status === 'invalid') anyInvalid = true;
      else output.set((keyResult as any).value, (valResult as any).value);
      i++;
    }
    return anyInvalid ? INVALID : valid(output);
  }
}

export function mapSchema<K extends AnySchema, V extends AnySchema>(keySchema: K, valueSchema: V): MapSchema<K, V> {
  return new MapSchema(keySchema, valueSchema);
}
